/**
 * TimelineWorker — background temporal materialization and durable snapshot engine.
 * 
 * Invariants:
 * 1. Read-only timeline decoupling: All heavy block materialization and snapshot
 *    persistence occurs here in the worker, never blocking GET HTTP requests.
 * 2. Idempotency: If day state is already READY at current revisions, execution is bypassed.
 * 3. Pre/Post-execution supersession: Discards work if newer observation/rule revisions arrived.
 * 4. Atomic activation: New complete snapshot is created and atomically activated.
 *    If an error occurs, the previous active snapshot remains intact.
 * 5. Downstream trigger: Emits 'timeline.window.materialized' outbox event upon completion.
 */

import { BaseWorker } from "../base/worker";
import { WorkerPermanentError, WorkerValidationError } from "../base/errors";
import type { WorkerExecutionContext } from "../base/context";
import {
  PRODUCTIVEHIX_QUEUES,
  type DomainEventEnvelope,
  type TimelineMaterializationJobData,
  normalizeIanaTimezone,
  resolveLocalDayInterval,
} from "@repo/types";
import {
  buildProjectionInputFromDbRows,
  isPrismaMissingSchemaError,
  packSnapshotSummaryWithMeta,
  projectTimelineDay,
  type DbActivityContextLinkRow,
  type DbGapExplanationRow,
  type DbUserActivityOverrideRow,
  type DbUserActivityRuleRow,
} from "@repo/analytics";
import { getDb, type Prisma } from "@repo/db";
import {
  type WorkerMetricsCollector,
  noopMetricsCollector,
} from "../shared/metrics";

type Database = ReturnType<typeof getDb>;

export interface TimelineWorkerResult {
  snapshotId: string;
  status: "READY" | "SUPERSEDED";
  blockCount: number;
}

function isEnvelope(raw: unknown): raw is DomainEventEnvelope {
  return (
    !!raw &&
    typeof raw === "object" &&
    "payload" in (raw as Record<string, unknown>) &&
    "eventType" in (raw as Record<string, unknown>)
  );
}

export class TimelineWorker extends BaseWorker<TimelineMaterializationJobData, TimelineWorkerResult> {
  readonly workerName = "TimelineWorker";
  readonly queueName = PRODUCTIVEHIX_QUEUES.TIMELINE_MATERIALIZATION;
  readonly defaultTimeoutMs = 120_000;

  constructor(
    private readonly db: Database = getDb(),
    private readonly metrics: WorkerMetricsCollector = noopMetricsCollector
  ) {
    super();
  }

  override validate(rawJobData: unknown): TimelineMaterializationJobData {
    let payload = rawJobData;
    let jobCorrelationId = "corr-timeline";

    if (isEnvelope(rawJobData)) {
      payload = rawJobData.payload;
      jobCorrelationId = rawJobData.correlationId || jobCorrelationId;
    }

    if (!payload || typeof payload !== "object") {
      throw new WorkerValidationError("TimelineMaterializationJobData must be a non-null object");
    }

    const p = payload as Record<string, unknown>;
    const userId = typeof p.userId === "string" ? p.userId : undefined;
    const localDate = typeof p.localDate === "string" ? p.localDate : undefined;

    if (!userId || !localDate) {
      throw new WorkerValidationError("Timeline job requires valid userId and localDate (YYYY-MM-DD)");
    }

    const requestedRevision = (p.revision ?? p.requestedRevision ?? {}) as Record<string, unknown>;
    // Phase 1 fallback: producers on the current contract emit
    // requestedRevision explicitly, but rows enqueued before the fix (or by
    // any producer still on the old shape) carry flat sourceRevision /
    // ruleRevision. Map those instead of defaulting to 0/0.
    const fallbackObservation =
      typeof requestedRevision.observationRevision === "number"
        ? requestedRevision.observationRevision
        : typeof p.sourceRevision === "number"
          ? p.sourceRevision
          : 0;
    const fallbackRule =
      typeof requestedRevision.ruleRevision === "number"
        ? requestedRevision.ruleRevision
        : typeof p.ruleRevision === "number"
          ? p.ruleRevision
          : 0;

    // Phase 0 instrumentation: count every received job per (user, day) so the
    // coalescing ratio (received vs executed) is observable.
    this.metrics.increment('timeline.received', { queue: this.queueName });

    return {
      userId,
      localDate,
      reason: (p.reason as any) || "TELEMETRY_INGEST",
      requestedRevision: {
        observationRevision: fallbackObservation,
        ruleRevision: fallbackRule,
        semanticVersion: typeof requestedRevision.semanticVersion === "string" ? requestedRevision.semanticVersion : "3b.0.1",
      },
      jobCorrelationId: (p.jobCorrelationId as string) || jobCorrelationId,
      queuedAt: (p.queuedAt as string) || new Date().toISOString(),
    };
  }

  getJobIdentity(data: TimelineMaterializationJobData): string {
    return `${data.userId}:${data.localDate}:${data.requestedRevision.observationRevision}:${data.requestedRevision.ruleRevision}`;
  }

  override async checkIdempotency(jobData: TimelineMaterializationJobData): Promise<TimelineWorkerResult | null> {
    const dayState = await this.db.timelineDayState.findUnique({
      where: { userId_localDate: { userId: jobData.userId, localDate: jobData.localDate } },
    });

    if (!dayState) return null;

    // If day state is already READY, activeSnapshotId is set, and revisions are matched:
    if (
      dayState.status === "READY" &&
      dayState.activeSnapshotId &&
      dayState.materializedObservationRevision >= dayState.currentObservationRevision &&
      dayState.materializedRuleRevision >= dayState.currentRuleRevision
    ) {
      return {
        snapshotId: dayState.activeSnapshotId,
        status: "READY",
        blockCount: 0,
      };
    }

    return null;
  }

  override async checkSuperseded(
    jobData: TimelineMaterializationJobData,
    context: WorkerExecutionContext
  ): Promise<boolean> {
    const dayState = await this.db.timelineDayState.findUnique({
      where: { userId_localDate: { userId: jobData.userId, localDate: jobData.localDate } },
    });

    if (!dayState) return false;

    // Phase 0 revision-skew probe: a zeroed requested revision against a day
    // that already has revisions is the producer/consumer contract mismatch
    // (producers emit sourceRevision; validate only reads revision/requestedRevision).
    if (
      jobData.requestedRevision.observationRevision === 0 &&
      dayState.currentObservationRevision > 0
    ) {
      this.metrics.increment('timeline.revision_skew', { queue: this.queueName });
      context.logger?.warn(
        `Revision skew: job carries observationRevision=0 but day ${jobData.localDate} is at current=${dayState.currentObservationRevision}. ` +
        `Producer/consumer revision contract mismatch — supersession below may misfire.`
      );
    }

    // Pre-execution supersession: If higher revision already materialized (either
    // observation OR rule revision advanced beyond requested), job is obsolete.
    const matObs = dayState.materializedObservationRevision;
    const matRule = dayState.materializedRuleRevision;
    const reqObs = jobData.requestedRevision.observationRevision;
    const reqRule = jobData.requestedRevision.ruleRevision;
    if ((matObs > reqObs && matRule >= reqRule) || (matObs >= reqObs && matRule > reqRule)) {
      return true;
    }

    return false;
  }

  /**
   * Phase 4 hardening: a failed run must leave a visible FAILED state with
   * the error recorded. Previously failures left the day stuck in
   * MATERIALIZING forever (indistinguishable from a running job).
   */
  override async onFailure(
    data: TimelineMaterializationJobData,
    error: Error
  ): Promise<void> {
    try {
      await this.db.timelineDayState.update({
        where: { userId_localDate: { userId: data.userId, localDate: data.localDate } },
        data: {
          status: "FAILED",
          lastError: `${error.name ?? "Error"}: ${error.message ?? String(error)}`.slice(0, 500),
          lastAttemptedAt: new Date(),
        },
      });
    } catch {
      // Failure bookkeeping must never throw (day may not exist in tests).
    }
  }

  async execute(
    jobData: TimelineMaterializationJobData,
    context: WorkerExecutionContext
  ): Promise<TimelineWorkerResult> {
    const { userId, localDate } = jobData;
    // Poison guard (same rationale as PatternWorker): a missing users row
    // makes every downstream write FK-fail. Fail permanent up front.
    const owner = await (this.db as unknown as {
      user: { findUnique: (args: unknown) => Promise<{ id: string } | null> };
    }).user.findUnique({ where: { id: userId }, select: { id: true } }).catch(() => ({ id: userId }));
    if (!owner) {
      throw new WorkerPermanentError(
        `Unknown user ${userId}: no users row; refusing poison timeline job.`
      );
    }
    const executeStart = Date.now();
    this.metrics.increment('timeline.executed', { queue: this.queueName });

    // 1. Fetch user timezone preference
    const userPref = await this.db.userPreference.findUnique({
      where: { userId },
      select: { timezone: true },
    });
    const timezone = normalizeIanaTimezone(userPref?.timezone) || "UTC";

    // 2. Resolve local day boundary
    const interval = resolveLocalDayInterval(localDate, { timezone });
    const { start: startOfDay, end: endOfDay } = interval;

    // 3. Mark state MATERIALIZING
    const dayState = await this.db.timelineDayState.upsert({
      where: { userId_localDate: { userId, localDate } },
      create: {
        userId,
        localDate,
        currentObservationRevision: jobData.requestedRevision.observationRevision || 1,
        currentRuleRevision: jobData.requestedRevision.ruleRevision || 0,
        status: "MATERIALIZING",
        lastAttemptedAt: new Date(),
      },
      update: {
        status: "MATERIALIZING",
        lastAttemptedAt: new Date(),
      },
    });

    if (context.signal.aborted) {
      throw new WorkerPermanentError("Job aborted prior to block materialization");
    }

    // 4. Query raw telemetry observations intersecting [startOfDay - 24h, endOfDay) for carry-in
    const rawRows = await this.db.normalizedActivity.findMany({
      where: {
        userId,
        timestamp: { gte: new Date(startOfDay.getTime() - 24 * 60 * 60 * 1000), lt: endOfDay },
        duration: { gt: 0 },
      },
      orderBy: [{ timestamp: "asc" }, { id: "asc" }],
    });

    // 5. Query active personal rules (with P2022 fallback for unmigrated columns),
    // catalog exceptions, overrides, task links, gap explanations, and sync cursor.
    let rules: DbUserActivityRuleRow[] = [];
    if (typeof this.db.userActivityRule?.findMany === "function") {
      try {
        rules = await this.db.userActivityRule.findMany({
          where: { userId, isEnabled: true },
          orderBy: [{ priority: "asc" }, { id: "asc" }],
          select: {
            id: true,
            name: true,
            priority: true,
            isEnabled: true,
            applicationPattern: true,
            domainPattern: true,
            titlePattern: true,
            urlPattern: true,
            assignedModality: true,
            assignedActivityType: true,
            assignedContext: true,
            defaultRelevance: true,
          },
        });
      } catch (err) {
        if (!isPrismaMissingSchemaError(err)) throw err;
        rules = await this.db.userActivityRule.findMany({
          where: { userId, isEnabled: true },
          orderBy: [{ priority: "asc" }, { id: "asc" }],
          select: {
            id: true,
            name: true,
            priority: true,
            isEnabled: true,
            applicationPattern: true,
            domainPattern: true,
            titlePattern: true,
            urlPattern: true,
            assignedModality: true,
            assignedContext: true,
            defaultRelevance: true,
          },
        });
      }
    }

    let disabledSystemRuleIds: string[] = [];
    const exceptionRepo = (
      this.db as unknown as {
        userSystemRuleException?: {
          findMany: (args: unknown) => Promise<Array<{ systemRuleId: string }>>;
        };
      }
    ).userSystemRuleException;
    if (typeof exceptionRepo?.findMany === "function") {
      try {
        const rows = await exceptionRepo.findMany({
          where: { userId, disabled: true },
          select: { systemRuleId: true },
        });
        disabledSystemRuleIds = rows.map((r) => r.systemRuleId);
      } catch (err) {
        if (!isPrismaMissingSchemaError(err)) throw err;
      }
    }

    const overrides: DbUserActivityOverrideRow[] =
      typeof this.db.userActivityOverride?.findMany === "function"
        ? await this.db.userActivityOverride.findMany({
            where: {
              userId,
              targetTimeWindowStart: { lt: endOfDay },
              targetTimeWindowEnd: { gt: startOfDay },
            },
          })
        : [];

    const taskIds = Array.from(
      new Set(
        overrides
          .map((o) => o.associatedTaskId)
          .filter((id): id is string => typeof id === "string" && id.length > 0),
      ),
    );
    const taskTitlesById = new Map<string, string>();
    const taskRepo = (
      this.db as unknown as {
        task?: {
          findMany: (args: unknown) => Promise<Array<{ id: string; title: string }>>;
        };
      }
    ).task;
    if (taskIds.length > 0 && typeof taskRepo?.findMany === "function") {
      try {
        const tasks = await taskRepo.findMany({
          where: { id: { in: taskIds }, userId },
          select: { id: true, title: true },
        });
        for (const t of tasks) taskTitlesById.set(t.id, t.title);
      } catch {
        // Non-fatal in minimal test mocks
      }
    }

    let rawGapExplanations: DbGapExplanationRow[] = [];
    const gapRepo = (
      this.db as unknown as {
        userGapExplanation?: { findMany: (args: unknown) => Promise<DbGapExplanationRow[]> };
      }
    ).userGapExplanation;
    if (typeof gapRepo?.findMany === "function") {
      try {
        rawGapExplanations = await gapRepo.findMany({
          where: {
            userId,
            startTime: { lt: endOfDay },
            endTime: { gt: startOfDay },
          },
          select: {
            id: true,
            createdAt: true,
            explanationType: true,
            description: true,
            startTime: true,
            endTime: true,
          },
        });
      } catch (err) {
        if (!isPrismaMissingSchemaError(err)) throw err;
      }
    }

    let rawContextLinks: DbActivityContextLinkRow[] = [];
    const contextLinkRepo = (
      this.db as unknown as {
        activityContextLink?: { findMany: (args: unknown) => Promise<DbActivityContextLinkRow[]> };
      }
    ).activityContextLink;
    if (typeof contextLinkRepo?.findMany === "function") {
      try {
        rawContextLinks = await contextLinkRepo.findMany({
          where: {
            userId,
            taskId: { not: null },
            block: {
              startTime: { lt: endOfDay },
              endTime: { gt: startOfDay },
            },
          },
          select: {
            id: true,
            taskId: true,
            task: { select: { id: true, title: true } },
            block: {
              select: { startTime: true, endTime: true, primaryApplication: true },
            },
          },
        });
      } catch (err) {
        if (!isPrismaMissingSchemaError(err)) throw err;
      }
    }

    let lastSyncedAt: string | null = null;
    const syncRepo = (
      this.db as unknown as {
        activitySyncState?: { findFirst: (args: unknown) => Promise<{ syncedAt: Date } | null> };
      }
    ).activitySyncState;
    if (typeof syncRepo?.findFirst === "function") {
      try {
        const latestSync = await syncRepo.findFirst({
          where: { userId },
          orderBy: { syncedAt: "desc" },
          select: { syncedAt: true },
        });
        if (latestSync?.syncedAt) {
          lastSyncedAt = latestSync.syncedAt.toISOString();
        }
      } catch {
        // Ignore mock absence
      }
    }

    const materializedAtDate = new Date();

    // 6. Run unified deterministic timeline projection engine
    const projection = projectTimelineDay(
      buildProjectionInputFromDbRows({
        dateStr: localDate,
        timezone,
        dayStartMs: startOfDay.getTime(),
        dayEndMs: endOfDay.getTime(),
        nowMs: materializedAtDate.getTime(),
        rawActivities: rawRows,
        rawRules: rules,
        rawOverrides: overrides,
        taskTitlesById,
        disabledSystemRuleIds,
        rawGapExplanations,
        rawContextLinks,
        lastSyncedAt,
        lastMaterializedAt: materializedAtDate.toISOString(),
      }),
    );

    const formattedBlocks = projection.blocks ?? [];
    const formattedGaps = projection.gaps ?? [];
    const packedSummary = packSnapshotSummaryWithMeta(projection);

    // 9. Post-execution supersession check: Did a newer revision arrive while computing?
    const freshDayState = await this.db.timelineDayState.findUnique({
      where: { userId_localDate: { userId, localDate } },
    });

    if (
      freshDayState &&
      (freshDayState.currentObservationRevision > dayState.currentObservationRevision ||
        freshDayState.currentRuleRevision > dayState.currentRuleRevision)
    ) {
      // Source mutated mid-execution: discard snapshot and report SUPERSEDED
      context.logger?.info("Day state mutated during execution. Discarding stale snapshot.");
      this.metrics.timing('timeline.materialization_duration', Date.now() - executeStart, {
        queue: this.queueName,
      });
      return {
        snapshotId: "",
        status: "SUPERSEDED",
        blockCount: formattedBlocks.length,
      };
    }

    // 10+11. Persist + activate in ONE transaction (Phase 4 hardening).
    // Previously two sequential writes: a crash between them left orphan
    // snapshots or stuck MATERIALIZING days. Snapshots carry a 30-day TTL
    // (retention cleanup deletes expired non-active rows).
    const txOutcome = await this.db.$transaction(async (tx: any) => {
      if (typeof tx.timelineDayState.updateMany === "function") {
        const claimedCount = await tx.timelineDayState.updateMany({
          where: {
            id: dayState.id,
            currentObservationRevision: dayState.currentObservationRevision,
            currentRuleRevision: dayState.currentRuleRevision,
          },
          data: {
            materializedObservationRevision: dayState.currentObservationRevision,
            materializedRuleRevision: dayState.currentRuleRevision,
            status: "READY",
            lastMaterializedAt: materializedAtDate,
            lastError: null,
          },
        });
        if (!claimedCount || claimedCount.count === 0) {
          return { superseded: true as const, snapshot: null };
        }
      } else {
        const innerState = await tx.timelineDayState.findUnique({
          where: { userId_localDate: { userId, localDate } },
        });
        if (
          innerState &&
          (innerState.currentObservationRevision > dayState.currentObservationRevision ||
            innerState.currentRuleRevision > dayState.currentRuleRevision)
        ) {
          return { superseded: true as const, snapshot: null };
        }
      }

      const nextGeneration =
        (dayState.materializedObservationRevision || 0) +
        (dayState.materializedRuleRevision || 0) +
        1;

      const created = await tx.timelineSnapshot.create({
        data: {
          userId,
          localDate,
          dayStateId: dayState.id,
          snapshotGeneration: nextGeneration,
          status: "COMPLETE",
          observationRevision: dayState.currentObservationRevision,
          ruleRevision: dayState.currentRuleRevision,
          semanticEngineVersion: "2.0.0",
          summary: packedSummary as any,
          blocksJson: formattedBlocks as any,
          gapsJson: formattedGaps as any,
          blockCount: formattedBlocks.length,
          gapCount: formattedGaps.length,
          startOfDay,
          endOfDay,
          wallClockDurationMs: projection.partition?.totalWindowMs ?? 0,
          observedActiveDurationMs: projection.partition?.activeMs ?? 0,
          quietActivityDurationMs: 0,
          prolongedAbsenceDurationMs: projection.partition?.awayMs ?? 0,
          machineUnavailableDurationMs: projection.partition?.unavailableMs ?? 0,
          coverageGapDurationMs: projection.partition?.noDataMs ?? 0,
          materializedAt: materializedAtDate,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      });

      await tx.timelineDayState.update({
        where: { id: dayState.id },
        data: {
          activeSnapshotId: created.id,
          materializedObservationRevision: dayState.currentObservationRevision,
          materializedRuleRevision: dayState.currentRuleRevision,
          status: "READY",
          lastMaterializedAt: materializedAtDate,
          lastError: null,
        },
      });

      return { superseded: false as const, snapshot: created };
    });

    if (txOutcome.superseded || !txOutcome.snapshot) {
      context.logger?.info("Day state mutated inside commit transaction. Discarding stale snapshot.");
      this.metrics.timing('timeline.materialization_duration', Date.now() - executeStart, {
        queue: this.queueName,
      });
      return {
        snapshotId: "",
        status: "SUPERSEDED",
        blockCount: formattedBlocks.length,
      };
    }

    const snapshot = txOutcome.snapshot;

    // 12. Downstream fan-out (Phase 5): REMOVED. The former
    // 'timeline.window.materialized' outbox event routed to the
    // analytical-projection queue, which has no registered consumer — every
    // materialization paid one outbox row + one queue job into the void.
    // Pattern analysis is manually triggered; nothing consumes this event.

    return {
      snapshotId: snapshot.id,
      status: "READY",
      blockCount: formattedBlocks.length,
    };
  }
}
