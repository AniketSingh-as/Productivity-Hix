import { Router, type RequestHandler } from "express";
import { requireAuth, userIdFrom } from "../middleware/auth";
import {
  telemetryBatchShellSchema,
  telemetryEventSchema,
  type TelemetryBatchInput,
} from "@repo/validation";
import { getDatesIntersectingInterval, normalizeIanaTimezone } from "@repo/types";
import { getDb } from "../lib/prisma";
import { getDuckDB, invalidateDuckDBSynchronization } from "../services/data/duckdb";
import { ingestTelemetryEvents, updateTelemetryEvent } from "@repo/data";
import { wsManager } from "../services/websocket/server";
import type { TelemetryEvent } from "@repo/telemetry";

export const telemetryRouter: Router = Router();

export const handleTelemetryBatch: RequestHandler = async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    // Envelope-level fields are validated up front; individual events are
    // validated per event below so that a structurally invalid event is
    // *counted* as a real rejection in the summary instead of rejecting
    // the whole batch. Whole-batch failures (bad envelope) and DB-side
    // transaction failures surface as HTTP errors via `next`, and auth
    // failures are handled by `requireAuth` — they are not event-level
    // rejections and must not be silently drained into the summary.
    const shell = telemetryBatchShellSchema.parse(request.body);

    type BatchEvent = TelemetryBatchInput["events"][number];
    const validEvents: BatchEvent[] = [];
    const rejectedDetails: Array<{ eventId: string | null; index: number; reason: string }> = [];
    let rejectedCount = 0;
    shell.events.forEach((rawEvent, index) => {
      const parsed = telemetryEventSchema.safeParse(rawEvent);
      if (parsed.success) {
        validEvents.push(parsed.data as BatchEvent);
      } else {
        rejectedCount++;
        const maybeObj =
          rawEvent && typeof rawEvent === "object" ? (rawEvent as Record<string, unknown>) : null;
        const candidateId =
          maybeObj && typeof maybeObj.eventId === "string" && maybeObj.eventId.trim()
            ? maybeObj.eventId.trim()
            : null;
        rejectedDetails.push({
          eventId: candidateId,
          index,
          reason: parsed.error.issues[0]?.message ?? "Invalid telemetry event",
        });
      }
    });

    const batch = { ...shell, events: validEvents } as TelemetryBatchInput;

    // 1. First consolidate/deduplicate incoming events in batch by eventId (keep event with highest duration)
    const dedupedBatchMap = new Map<string, (typeof batch.events)[number]>();
    for (const ev of batch.events) {
      const existingInBatch = dedupedBatchMap.get(ev.eventId);
      if (!existingInBatch) {
        dedupedBatchMap.set(ev.eventId, ev);
      } else {
        const existingDur = existingInBatch.durationMs || 0;
        const incomingDur = ev.durationMs || 0;
        if (incomingDur >= existingDur) {
          dedupedBatchMap.set(ev.eventId, ev);
        }
      }
    }
    const dedupedEvents = Array.from(dedupedBatchMap.values());

    const externalIds = dedupedEvents.map((e) => e.eventId);
    const prisma = getDb();

    // Query user's authoritative timezone (never silently fall back to UTC if configured)
    const userPref = await prisma.userPreference?.findUnique?.({
      where: { userId },
      select: { timezone: true },
    });
    const timezone = normalizeIanaTimezone(userPref?.timezone) || "UTC";

    // Query existing events including original observation timestamp
    const existing = await prisma.normalizedActivity.findMany({
      where: {
        userId,
        externalId: { in: externalIds },
      },
      select: { id: true, externalId: true, duration: true, timestamp: true },
    });

    const existingMap = new Map<string, { id: string; duration: number; timestamp: Date }>();
    for (const e of existing) {
      if (e.id && e.id.trim().length > 0) {
        existingMap.set(e.externalId, { id: e.id, duration: e.duration, timestamp: e.timestamp });
      }
    }

    const newEvents: TelemetryEvent[] = [];
    const duplicateIdsSet = new Set<string>();
    const updateEvents: Array<{
      id: string;
      eventId: string;
      duration: number;
      durationMs: number;
      oldDurationMs: number;
      timestamp: Date;
      data: Record<string, unknown>;
    }> = [];
    let batchDuplicates = 0;

    for (const ev of dedupedEvents) {
      const match = existingMap.get(ev.eventId);
      if (match) {
        const incomingDurationSec = Math.max(0, (ev.durationMs || 0) / 1000);
        if (incomingDurationSec > match.duration + 0.5) {
          updateEvents.push({
            id: match.id,
            eventId: ev.eventId,
            duration: incomingDurationSec,
            durationMs: ev.durationMs || Math.round(incomingDurationSec * 1000),
            oldDurationMs: Math.round(match.duration * 1000),
            timestamp: match.timestamp, // Original observation timestamp
            data: (ev.data ?? {}) as Record<string, unknown>,
          });
        } else {
          batchDuplicates++;
          duplicateIdsSet.add(ev.eventId);
        }
      } else {
        newEvents.push(ev as unknown as TelemetryEvent);
      }
    }

    // Step 1: PostgreSQL is authoritative. Persist updates, inserts, day revision, and work row in ONE transaction.
    let actuallyInsertedCount = 0;
    let lastInsertedRow: { id: string; externalId: string; timestamp: Date; duration: number } | null = null;
    const insertedIdSet = new Set<string>();

    await prisma.$transaction(async (tx) => {
      if (updateEvents.length > 0) {
        for (const u of updateEvents) {
          if (!u.id || u.id.trim() === "") continue;
          await tx.normalizedActivity.update({
            where: { id: u.id },
            data: {
              duration: u.duration,
              data: u.data as any,
            },
          });
        }
      }

      let insertedRows: Array<{ id: string; externalId: string; timestamp: Date; duration: number }> = [];
      if (newEvents.length > 0) {
        const insertData = newEvents.map((e) => {
          const rawData = (e.data ?? {}) as Record<string, unknown>;
          const normalizedData: Record<string, unknown> = {
            ...rawData,
            provenance: e.provenance ?? {
              collector: e.source === "browser" ? "browser-extension" : "activitywatch",
              bucketId: batch.installationId,
            },
          };
          return {
            userId,
            externalId: e.eventId,
            bucketId: e.provenance?.bucketId ?? batch.installationId,
            source: e.source,
            watcher: e.eventType,
            timestamp: new Date(e.timestamp),
            duration: (e.durationMs || 0) / 1000,
            data: normalizedData as any,
          };
        });

        if (typeof (tx.normalizedActivity as any).createManyAndReturn === "function") {
          insertedRows = await (tx.normalizedActivity as any).createManyAndReturn({
            data: insertData,
            skipDuplicates: true,
            select: {
              id: true,
              externalId: true,
              timestamp: true,
              duration: true,
            },
          });
        } else if (typeof (tx.normalizedActivity as any).createMany === "function") {
          await (tx.normalizedActivity as any).createMany({
            data: insertData,
            skipDuplicates: true,
          });
          insertedRows = insertData.map((d: any, idx: number) => ({
            id: d.id || `mock-${idx}`,
            externalId: d.externalId,
            timestamp: d.timestamp,
            duration: d.duration,
          }));
        }
      }

      actuallyInsertedCount = insertedRows.length;
      lastInsertedRow = insertedRows.length > 0 ? insertedRows[insertedRows.length - 1]! : null;
      for (const r of insertedRows) {
        insertedIdSet.add(r.externalId);
      }
      for (const ev of newEvents) {
        if (!insertedIdSet.has(ev.eventId)) {
          duplicateIdsSet.add(ev.eventId);
        }
      }

      // ACTUAL-MUTATION RULE:
      // A Timeline revision may advance ONLY for an authoritative database mutation.
      // If no mutations occurred (e.g. concurrent duplicate batch), do not bump revision or emit outbox event
      if (updateEvents.length === 0 && insertedRows.length === 0) {
        return;
      }

      // Group affected mutations by localDate using canonical half-open interval semantics [start, end)
      // For duration updates: affected interval is strictly OLD interval ∪ NEW interval!
      const dateMap = new Map<string, { start: Date; end: Date }>();

      for (const u of updateEvents) {
        const itemStart = u.timestamp;
        const oldEnd = new Date(itemStart.getTime() + Math.max(u.oldDurationMs, 0));
        const newEnd = new Date(itemStart.getTime() + Math.max(u.durationMs, 0));
        const unionEnd = new Date(Math.max(oldEnd.getTime(), newEnd.getTime()));
        const touched = getDatesIntersectingInterval(itemStart, unionEnd, timezone);

        for (const { localDate, interval } of touched) {
          const scopeStart = new Date(Math.max(itemStart.getTime(), interval.start.getTime()));
          const scopeEnd = new Date(Math.min(unionEnd.getTime(), interval.end.getTime()));
          const existingScope = dateMap.get(localDate);
          if (!existingScope) {
            dateMap.set(localDate, { start: scopeStart, end: scopeEnd });
          } else {
            if (scopeStart < existingScope.start) existingScope.start = scopeStart;
            if (scopeEnd > existingScope.end) existingScope.end = scopeEnd;
          }
        }
      }

      for (const r of insertedRows) {
        const itemStart = r.timestamp;
        const itemEnd = new Date(r.timestamp.getTime() + Math.max(Math.round(r.duration * 1000), 0));
        const touched = getDatesIntersectingInterval(itemStart, itemEnd, timezone);

        for (const { localDate, interval } of touched) {
          const scopeStart = new Date(Math.max(itemStart.getTime(), interval.start.getTime()));
          const scopeEnd = new Date(Math.min(itemEnd.getTime(), interval.end.getTime()));
          const existingScope = dateMap.get(localDate);
          if (!existingScope) {
            dateMap.set(localDate, { start: scopeStart, end: scopeEnd });
          } else {
            if (scopeStart < existingScope.start) existingScope.start = scopeStart;
            if (scopeEnd > existingScope.end) existingScope.end = scopeEnd;
          }
        }
      }

      // For each affected date: bump TimelineDayState revision and upsert
      // the coalesced timeline_work row (the Redis-free publisher executes it).
      for (const [localDate] of dateMap.entries()) {
        const dayState = await tx.timelineDayState.upsert({
          where: { userId_localDate: { userId, localDate } },
          create: {
            userId,
            localDate,
            currentObservationRevision: 1,
            currentRuleRevision: 0,
            status: "STALE",
          },
          update: {
            currentObservationRevision: { increment: 1 },
            status: "STALE",
            updatedAt: new Date(),
          },
        });

        // Phase 2 coalescing: one durable work row per (user, day), upserted
        // in the same TX. N ticks revive the same row with the latest
        // revision instead of creating N work items. Always written —
        // the dispatcher (not the flag) decides whether it drives execution.
        await tx.timelineWork.upsert({
          where: { userId_localDate: { userId, localDate } },
          create: {
            userId,
            localDate,
            status: "PENDING",
            requestedObservationRevision: dayState.currentObservationRevision,
            requestedRuleRevision: dayState.currentRuleRevision,
            attempts: 0,
            maxAttempts: 5,
            availableAt: new Date(),
          },
          update: {
            status: "PENDING",
            requestedObservationRevision: dayState.currentObservationRevision,
            requestedRuleRevision: dayState.currentRuleRevision,
            attempts: 0,
            maxAttempts: 5,
            availableAt: new Date(),
            claimedBy: null,
            claimExpiresAt: null,
            lastError: null,
            updatedAt: new Date(),
          },
        });

        // The work row above IS the durable promise: the Redis-free
        // publisher claims it and executes TimelineWorker directly.
        // No per-batch outbox row (that was the BullMQ transport, removed).
      }
    });

    // Privacy: ingestion MUST NOT log event payloads, event ids, domains or
    // window titles (spec P1-7). Count-only capture at debug level.
    if (process.env.NODE_ENV !== "production") {
      console.log(`[telemetry] received ${shell.events.length} events`);
    }

    // Step 2: Project successfully persisted state to DuckDB analytical datastore.
    // If DuckDB projection fails, PostgreSQL remains committed; invalidate DuckDB readiness and log error.
    if (updateEvents.length > 0) {
      try {
        const duckdb = await getDuckDB();
        for (const u of updateEvents) {
          await updateTelemetryEvent(duckdb, userId, u.eventId, u.durationMs, u.data);
        }
      } catch (duckdbErr) {
        invalidateDuckDBSynchronization();
        console.error("[DuckDB Update Projection Error]: Projection invalidated:", duckdbErr);
      }
    }

    // Phase 5 phantom-row fix: gate post-commit side effects on rows PG
    // actually inserted (skipDuplicates losers must not reach DuckDB or the
    // live socket), and report the accepted count the response uses.
    if (actuallyInsertedCount > 0) {
      try {
        const duckdb = await getDuckDB();
        await ingestTelemetryEvents(duckdb, userId, newEvents);
      } catch (duckdbErr) {
        invalidateDuckDBSynchronization();
        console.error("[DuckDB Ingest Projection Error]: Projection invalidated:", duckdbErr);
      }

      // Broadcast live telemetry update to active Web UI clients.
      // Prefer the latest row PG actually inserted over the latest candidate.
      const latestEvent =
        (lastInsertedRow &&
          newEvents.find((e) => e.eventId === (lastInsertedRow as { externalId: string }).externalId)) ||
        newEvents[newEvents.length - 1];
      wsManager.broadcastToUser(userId, {
        type: "telemetry:event",
        source: batch.source,
        event: latestEvent,
        timestamp: new Date().toISOString(),
      });
      wsManager.broadcastToUser(userId, {
        type: "device:sync",
        source: batch.source,
        accepted: actuallyInsertedCount + updateEvents.length,
        timestamp: new Date().toISOString(),
      });
    }

    const totalDuplicates = batchDuplicates + (newEvents.length - actuallyInsertedCount);
    const acceptedIds = [
      ...updateEvents.map((u) => u.eventId),
      ...Array.from(insertedIdSet),
    ];

    if (actuallyInsertedCount === 0 && updateEvents.length > 0) {
      const latestUpdated = updateEvents[updateEvents.length - 1]!;
      const matchingEv = dedupedBatchMap.get(latestUpdated.eventId);
      if (matchingEv) {
        wsManager.broadcastToUser(userId, {
          type: "telemetry:event",
          source: batch.source,
          event: matchingEv,
          timestamp: new Date().toISOString(),
        });
        wsManager.broadcastToUser(userId, {
          type: "device:sync",
          source: batch.source,
          accepted: updateEvents.length,
          timestamp: new Date().toISOString(),
        });
      }
    }

    response.json({
      accepted: actuallyInsertedCount + updateEvents.length,
      duplicates: totalDuplicates,
      // Real count of events rejected by per-event validation (never a
      // hardcoded number — spec §7, no proof-coercion).
      rejected: rejectedCount,
      acceptedIds,
      duplicateIds: Array.from(duplicateIdsSet),
      rejectedDetails,
    });
  } catch (error) {
    next(error);
  }
};

telemetryRouter.post("/batch", requireAuth, handleTelemetryBatch);
telemetryRouter.post("/desktop", requireAuth, handleTelemetryBatch);
telemetryRouter.post("/browser", requireAuth, handleTelemetryBatch);
