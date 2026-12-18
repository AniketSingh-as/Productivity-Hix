import {
  attributionCorrectionCreateSchema,
  attributionCorrectionListQuerySchema,
} from "@repo/validation";
import {
  createCorrection,
  listCorrections,
} from "../services/attribution-corrections/service";

import { Router } from "express";
import { ZodError } from "zod";
import {
  attributionTaskLinkCreateSchema,
  attributionTaskLinkDeleteSchema,
  gapExplanationCreateSchema,
} from "@repo/validation";
import { requireAuth, userIdFrom } from "../middleware/auth";
import { getDb } from "../lib/prisma";
import { emitOverrideRuleChangedTx } from "../services/activity/timeline-invalidation";

export const attributionCorrectionsRouter: Router = Router();

attributionCorrectionsRouter.use(requireAuth);

const GAP_REASON_LABELS: Record<string, string> = {
  AFK: "Stepped away from computer",
  OFFLINE_WORK: "Offline work",
  MEETING: "Offline meeting or call",
  BREAK: "Rest or break",
  SLEEP: "Rest or sleep",
  COMMUTE: "Travel or commute",
  DEVICE_OFF: "Device powered off or sleeping",
  PRIVACY_PAUSED: "Tracking paused by user",
  OTHER: "User explained gap",
};

attributionCorrectionsRouter.post("/task-link", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const input = attributionTaskLinkCreateSchema.parse(request.body);
    const start = new Date(input.targetTimeWindowStart);
    const end = new Date(input.targetTimeWindowEnd);
    const correlationId =
      (request.headers["x-correlation-id"] as string) ||
      `corr-task-link-${Date.now()}-${Math.random().toString(36).substring(7)}`;

    const result = await getDb().$transaction(async (tx) => {
      const task = await tx.task.findFirst({
        where: { id: input.taskId, userId },
        select: { id: true, title: true },
      });
      if (!task) {
        return { notFound: "Task not found" as const };
      }

      // Replace existing intent-task links in exact same window/application so one link wins cleanly
      await tx.userActivityOverride.deleteMany({
        where: {
          userId,
          targetClaimFamily: "INTENT_ASSOCIATION",
          associatedTaskId: { not: null },
          targetTimeWindowStart: start,
          targetTimeWindowEnd: end,
          targetApplication: input.targetApplication || "*",
        },
      });

      const taskLink = await tx.userActivityOverride.create({
        data: {
          userId,
          targetTimeWindowStart: start,
          targetTimeWindowEnd: end,
          targetApplication: input.targetApplication || "*",
          targetClaimFamily: "INTENT_ASSOCIATION",
          targetClaimType: "TOPIC_CONTEXT",
          overriddenValue: task.title,
          associatedTaskId: task.id,
          reason: input.reason ?? "User attributed timeline block to task",
        },
      });

      await emitOverrideRuleChangedTx(tx, {
        userId,
        correlationId,
        start,
        end,
      });

      return { notFound: null, taskLink, taskTitle: task.title };
    });

    if (result.notFound) {
      response.status(404).json({ error: result.notFound });
      return;
    }

    response.status(201).json({
      taskLink: result.taskLink,
      taskTitle: result.taskTitle,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      response.status(400).json({ error: error.issues[0]?.message ?? "Invalid task link payload" });
      return;
    }
    next(error);
  }
});

attributionCorrectionsRouter.delete("/task-link", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const rawInput =
      request.body && Object.keys(request.body).length > 0 ? request.body : request.query;
    const input = attributionTaskLinkDeleteSchema.parse(rawInput);

    const correlationId =
      (request.headers["x-correlation-id"] as string) ||
      `corr-task-unlink-${Date.now()}-${Math.random().toString(36).substring(7)}`;

    const where: Record<string, unknown> = {
      userId,
      targetClaimFamily: "INTENT_ASSOCIATION",
      associatedTaskId: { not: null },
    };
    if (input.id) where.id = input.id;
    if (input.taskId) where.associatedTaskId = input.taskId;
    if (input.targetTimeWindowStart) {
      where.targetTimeWindowStart = new Date(input.targetTimeWindowStart);
    }
    if (input.targetTimeWindowEnd) {
      where.targetTimeWindowEnd = new Date(input.targetTimeWindowEnd);
    }

    const existing = await getDb().userActivityOverride.findMany({
      where: where as never,
      select: { id: true, targetTimeWindowStart: true, targetTimeWindowEnd: true },
    });

    if (existing.length === 0) {
      response.status(404).json({ error: "Task attribution link not found" });
      return;
    }

    await getDb().$transaction(async (tx) => {
      await tx.userActivityOverride.deleteMany({
        where: { id: { in: existing.map((e) => e.id) }, userId },
      });

      const minStart = new Date(
        Math.min(...existing.map((e) => e.targetTimeWindowStart.getTime())),
      );
      const maxEnd = new Date(
        Math.max(...existing.map((e) => e.targetTimeWindowEnd.getTime())),
      );
      await emitOverrideRuleChangedTx(tx, {
        userId,
        correlationId,
        start: minStart,
        end: maxEnd,
      });
    });

    response.json({ deleted: true, count: existing.length });
  } catch (error) {
    if (error instanceof ZodError) {
      response.status(400).json({ error: error.issues[0]?.message ?? "Invalid task unlink payload" });
      return;
    }
    next(error);
  }
});

attributionCorrectionsRouter.post("/gaps/explain", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const input = gapExplanationCreateSchema.parse(request.body);
    const startTime = new Date(input.startTime);
    const endTime = new Date(input.endTime);
    const durationSeconds = Math.max(1, Math.round((endTime.getTime() - startTime.getTime()) / 1000));

    const correlationId =
      (request.headers["x-correlation-id"] as string) ||
      `corr-gap-explain-${Date.now()}-${Math.random().toString(36).substring(7)}`;

    const result = await getDb().$transaction(async (tx) => {
      if (input.goalId) {
        const goal = await tx.dailyGoal.findFirst({
          where: { id: input.goalId, userId },
          select: { id: true },
        });
        if (!goal) {
          return { notFound: "Goal not found" as const };
        }
      }

      let gap =
        input.gapId
          ? await tx.telemetryCoverageGap.findFirst({
              where: { id: input.gapId, userId },
            })
          : null;

      if (!gap) {
        gap = await tx.telemetryCoverageGap.findFirst({
          where: { userId, startTime, endTime },
        });
      }

      if (!gap) {
        gap = await tx.telemetryCoverageGap.create({
          data: {
            userId,
            startTime,
            endTime,
            durationSeconds,
            coverageState: "UNKNOWN_SILENCE",
            reconciliationState: "EXPLAINED",
          },
        });
      } else {
        gap = await tx.telemetryCoverageGap.update({
          where: { id: gap.id },
          data: {
            reconciliationState: "EXPLAINED",
          },
        });
      }

      // Replace prior explanations on this exact gap window so edit/update stays clean
      await tx.userGapExplanation.deleteMany({
        where: { gapId: gap.id, userId },
      });

      const explanation = await tx.userGapExplanation.create({
        data: {
          gapId: gap.id,
          userId,
          startTime,
          endTime,
          explanationType: input.reasonCode,
          description: input.note ?? GAP_REASON_LABELS[input.reasonCode] ?? input.reasonCode,
          associatedGoalId: input.goalId ?? null,
        },
      });

      await emitOverrideRuleChangedTx(tx, {
        userId,
        correlationId,
        start: startTime,
        end: endTime,
      });

      return { notFound: null, gap, explanation };
    });

    if (result.notFound) {
      response.status(404).json({ error: result.notFound });
      return;
    }

    response.status(201).json({
      gap: result.gap,
      explanation: result.explanation,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      response.status(400).json({ error: error.issues[0]?.message ?? "Invalid gap explanation" });
      return;
    }
    next(error);
  }
});

attributionCorrectionsRouter.get("/gaps", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const explanations = await getDb().userGapExplanation.findMany({
      where: { userId },
      orderBy: { startTime: "desc" },
      take: 100,
    });
    response.json({ explanations });
  } catch (error) {
    next(error);
  }
});

attributionCorrectionsRouter.get("/", async (request, response, next) => {
  try {
    const query = attributionCorrectionListQuerySchema.parse(request.query);
    response.json(await listCorrections(userIdFrom(request), query));
  } catch (error) {
    next(error);
  }
});

attributionCorrectionsRouter.post("/", async (request, response, next) => {
  try {
    const input = attributionCorrectionCreateSchema.parse(request.body);
    response.status(201).json(await createCorrection(userIdFrom(request), input));
  } catch (error) {
    next(error);
  }
});
