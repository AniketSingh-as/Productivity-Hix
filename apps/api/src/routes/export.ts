import { Router } from "express";
import { z } from "zod";
import { getDb } from "../lib/prisma";
import { requireAuth, userIdFrom } from "../middleware/auth";

export const exportRouter: Router = Router();
exportRouter.use(requireAuth);

const ACCOUNT_ENTITY_LIMIT = 5000;
const TELEMETRY_DEFAULT_LIMIT = 5000;
const TELEMETRY_MAX_LIMIT = 25000;
const TELEMETRY_STREAM_CHUNK = 500;

const telemetryExportQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  limit: z.coerce.number().int().min(1).max(TELEMETRY_MAX_LIMIT).optional(),
  cursor: z.string().trim().min(1).optional(),
  format: z.enum(["json", "ndjson"]).default("json"),
});

exportRouter.get("/", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const db = getDb();
    const snapshotBefore = new Date();
    const takeLimit = ACCOUNT_ENTITY_LIMIT + 1;

    const [
      user,
      preferences,
      plans,
      tasks,
      workSessions,
      checkIns,
      learningAssessments,
      rules,
      overrides,
      desktopDevices,
      browserInstallations,
    ] = await Promise.all([
      db.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          displayName: true,
          avatarUrl: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      db.userPreference
        ?.findUnique?.({
          where: { userId },
          select: {
            dayBoundary: true,
            quietHoursEnabled: true,
            quietHoursStart: true,
            quietHoursEnd: true,
            timezone: true,
            suppressCheckInsDuringFocus: true,
            revision: true,
            updatedAt: true,
          },
        })
        .catch(() => null) ?? null,
      db.dailyPlan
        ?.findMany?.({
          where: { userId, createdAt: { lte: snapshotBefore } },
          select: {
            id: true,
            date: true,
            createdAt: true,
            goals: {
              select: {
                id: true,
                title: true,
                order: true,
                outcome: true,
                createdAt: true,
              },
            },
          },
          orderBy: { date: "desc" },
          take: takeLimit,
        })
        .catch(() => []) ?? [],
      db.task.findMany({
        where: { userId, createdAt: { lte: snapshotBefore } },
        select: {
          id: true,
          title: true,
          description: true,
          status: true,
          priority: true,
          plannedDurationMinutes: true,
          plannedStart: true,
          dueAt: true,
          completedAt: true,
          goalId: true,
          productiveDate: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: takeLimit,
      }),
      db.workSession.findMany({
        where: { userId, startedAt: { lte: snapshotBefore } },
        select: {
          id: true,
          taskId: true,
          startedAt: true,
          endedAt: true,
          durationSeconds: true,
          targetDurationMinutes: true,
          isPaused: true,
          pausedAt: true,
          notes: true,
          source: true,
          createdAt: true,
        },
        orderBy: { startedAt: "desc" },
        take: takeLimit,
      }),
      db.checkIn.findMany({
        where: { userId, createdAt: { lte: snapshotBefore } },
        select: {
          id: true,
          workSessionId: true,
          taskId: true,
          windowStart: true,
          windowEnd: true,
          activityAssessment: true,
          alignment: true,
          reasons: true,
          state: true,
          energy: true,
          focus: true,
          note: true,
          eventType: true,
          provenance: true,
          intent: true,
          progress: true,
          blocker: true,
          productive: true,
          outcome: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: takeLimit,
      }),
      db.learningAssessment.findMany({
        where: { userId, createdAt: { lte: snapshotBefore } },
        select: {
          id: true,
          topic: true,
          scheduledAt: true,
          completedAt: true,
          score: true,
          createdAt: true,
          questions: {
            select: {
              id: true,
              prompt: true,
              expectedAnswer: true,
              answer: {
                select: {
                  answer: true,
                  evaluationMode: true,
                  selfRating: true,
                  skipped: true,
                  score: true,
                  answeredAt: true,
                },
              },
            },
          },
        },
        orderBy: { scheduledAt: "desc" },
        take: takeLimit,
      }),
      db.userActivityRule
        ?.findMany?.({
          where: { userId },
          select: {
            id: true,
            name: true,
            isEnabled: true,
            priority: true,
            applicationPattern: true,
            domainPattern: true,
            titlePattern: true,
            urlPattern: true,
            assignedModality: true,
            assignedActivityType: true,
            assignedContext: true,
            createdAt: true,
          },
        })
        .catch(() => []) ?? [],
      db.userActivityOverride
        ?.findMany?.({
          where: { userId },
          select: {
            id: true,
            targetTimeWindowStart: true,
            targetTimeWindowEnd: true,
            targetApplication: true,
            targetClaimFamily: true,
            targetClaimType: true,
            overriddenValue: true,
            associatedTaskId: true,
            reason: true,
            createdAt: true,
          },
          orderBy: { targetTimeWindowStart: "desc" },
          take: takeLimit,
        })
        .catch(() => []) ?? [],
      db.desktopDevice.findMany({
        where: { userId },
        select: {
          id: true,
          name: true,
          hostname: true,
          platform: true,
          osVersion: true,
          lastActiveAt: true,
          createdAt: true,
        },
      }),
      db.browserInstallation.findMany({
        where: { userId },
        select: {
          id: true,
          browser: true,
          extensionVersion: true,
          lastActiveAt: true,
          createdAt: true,
        },
      }),
    ]);

    const clip = <T,>(arr: T[]) => ({
      rows: arr.slice(0, ACCOUNT_ENTITY_LIMIT),
      truncated: arr.length > ACCOUNT_ENTITY_LIMIT,
    });

    const pClip = clip(plans);
    const tClip = clip(tasks);
    const sClip = clip(workSessions);
    const cClip = clip(checkIns);
    const lClip = clip(learningAssessments);
    const oClip = clip(overrides);

    const anyTruncated =
      pClip.truncated ||
      tClip.truncated ||
      sClip.truncated ||
      cClip.truncated ||
      lClip.truncated ||
      oClip.truncated;

    const exportPayload = {
      exportVersion: "1.1",
      exportedAt: new Date().toISOString(),
      snapshotBefore: snapshotBefore.toISOString(),
      meta: {
        limitPerCollection: ACCOUNT_ENTITY_LIMIT,
        truncated: anyTruncated,
        truncatedCollections: {
          plans: pClip.truncated,
          tasks: tClip.truncated,
          workSessions: sClip.truncated,
          checkIns: cClip.truncated,
          learningAssessments: lClip.truncated,
          overrides: oClip.truncated,
        },
      },
      user,
      preferences,
      counts: {
        plans: pClip.rows.length,
        tasks: tClip.rows.length,
        workSessions: sClip.rows.length,
        checkIns: cClip.rows.length,
        learningAssessments: lClip.rows.length,
        rules: rules.length,
        overrides: oClip.rows.length,
        desktopDevices: desktopDevices.length,
        browserInstallations: browserInstallations.length,
      },
      data: {
        plans: pClip.rows,
        tasks: tClip.rows,
        workSessions: sClip.rows,
        checkIns: cClip.rows,
        learningAssessments: lClip.rows,
        rules,
        overrides: oClip.rows,
        devices: {
          desktop: desktopDevices,
          browser: browserInstallations,
        },
      },
    };

    response.setHeader("Content-Type", "application/json");
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="productivehix-export-${new Date().toISOString().slice(0, 10)}.json"`,
    );
    response.json(exportPayload);
  } catch (error) {
    next(error);
  }
});

exportRouter.get("/telemetry", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const db = getDb();
    const query = telemetryExportQuerySchema.parse(request.query);
    const snapshotBefore =
      query.to && query.to.getTime() < Date.now() ? query.to : new Date();
    const effectiveLimit = query.limit ?? TELEMETRY_DEFAULT_LIMIT;

    let cursorCondition: Record<string, unknown> | undefined;
    if (query.cursor) {
      cursorCondition = { id: query.cursor };
    }

    const timeFilter: Record<string, Date> = {
      lte: snapshotBefore,
      ...(query.from ? { gte: query.from } : {}),
    };

    let aborted = false;
    request.on("close", () => {
      aborted = true;
    });

    if (query.format === "ndjson") {
      response.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
      response.setHeader(
        "Content-Disposition",
        `attachment; filename="productivehix-telemetry-${new Date().toISOString().slice(0, 10)}.ndjson"`,
      );

      let cursorId: string | undefined = query.cursor;
      let returnedCount = 0;
      let hasMore = false;

      while (!aborted && returnedCount < effectiveLimit) {
        const remaining = effectiveLimit - returnedCount;
        const pageTake = Math.min(TELEMETRY_STREAM_CHUNK, remaining) + 1;

        const batch = await db.normalizedActivity.findMany({
          where: {
            userId,
            timestamp: timeFilter,
          },
          select: {
            id: true,
            externalId: true,
            bucketId: true,
            source: true,
            watcher: true,
            timestamp: true,
            duration: true,
            data: true,
          },
          orderBy: [{ timestamp: "desc" }, { id: "desc" }],
          ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
          take: pageTake,
        });

        if (aborted) break;

        if (batch.length === 0) {
          hasMore = false;
          break;
        }

        const pageRows = batch.slice(0, Math.min(TELEMETRY_STREAM_CHUNK, remaining));
        hasMore = batch.length > pageRows.length;

        for (const row of pageRows) {
          response.write(
            JSON.stringify({
              id: row.id,
              externalId: row.externalId,
              bucketId: row.bucketId,
              source: row.source,
              watcher: row.watcher,
              timestamp: row.timestamp.toISOString(),
              duration: row.duration,
              data: row.data,
            }) + "\n",
          );
        }

        returnedCount += pageRows.length;
        cursorId = pageRows[pageRows.length - 1]?.id;

        if (!hasMore || pageRows.length < Math.min(TELEMETRY_STREAM_CHUNK, remaining)) {
          break;
        }
      }

      if (!aborted) {
        response.write(
          JSON.stringify({
            type: "export_meta",
            exportVersion: "1.1",
            snapshotBefore: snapshotBefore.toISOString(),
            range: {
              from: query.from?.toISOString() ?? null,
              to: snapshotBefore.toISOString(),
            },
            limit: effectiveLimit,
            returnedCount,
            truncated: hasMore,
            nextCursor: hasMore ? (cursorId ?? null) : null,
          }) + "\n",
        );
        response.end();
      }
      return;
    }

    const telemetryRows = await db.normalizedActivity.findMany({
      where: {
        userId,
        timestamp: timeFilter,
      },
      select: {
        id: true,
        externalId: true,
        bucketId: true,
        source: true,
        watcher: true,
        timestamp: true,
        duration: true,
        data: true,
      },
      orderBy: [{ timestamp: "desc" }, { id: "desc" }],
      ...(cursorCondition ? { cursor: cursorCondition as { id: string }, skip: 1 } : {}),
      take: effectiveLimit + 1,
    });

    if (aborted) return;

    const hasMore = telemetryRows.length > effectiveLimit;
    const boundedRows = telemetryRows.slice(0, effectiveLimit);
    const nextCursor = hasMore ? (boundedRows[boundedRows.length - 1]?.id ?? null) : null;

    const exportPayload = {
      exportVersion: "1.1",
      exportedAt: new Date().toISOString(),
      snapshotBefore: snapshotBefore.toISOString(),
      range: {
        from: query.from?.toISOString() ?? null,
        to: snapshotBefore.toISOString(),
      },
      meta: {
        limit: effectiveLimit,
        returnedCount: boundedRows.length,
        truncated: hasMore,
        hasMore,
        nextCursor,
      },
      counts: {
        telemetryEvents: boundedRows.length,
      },
      data: {
        telemetry: boundedRows,
      },
    };

    response.setHeader("Content-Type", "application/json");
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="productivehix-telemetry-${new Date().toISOString().slice(0, 10)}.json"`,
    );
    response.json(exportPayload);
  } catch (error) {
    next(error);
  }
});
