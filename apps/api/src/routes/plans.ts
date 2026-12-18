import { Router } from "express";
import { dailyPlanUpsertSchema, goalOutcomeUpdateSchema } from "@repo/validation";
import {
  normalizeIanaTimezone,
  resolveProductiveDay,
  resolveTomorrowProductiveDay,
} from "@repo/types";
import { requireAuth, userIdFrom } from "../middleware/auth";
import { getDb } from "../lib/prisma";
import {
  getDayPlan,
  upsertPlan,
  updateGoalOutcome,
  deleteGoal,
} from "../services/plans/service";

export const plansRouter: Router = Router();
plansRouter.use(requireAuth);

async function resolveEffectiveDayParams(
  userId: string,
  reqTimezone?: string,
  reqBoundary?: string,
) {
  let timezone = normalizeIanaTimezone(reqTimezone) ?? undefined;
  let boundary = reqBoundary?.trim() || undefined;
  if (!timezone || !boundary) {
    try {
      const dbAny = getDb() as unknown as {
        userPreference?: {
          findUnique?: (args: unknown) => Promise<{ timezone?: string | null; dayBoundary?: string | null } | null>;
        };
      };
      const pref = await dbAny.userPreference?.findUnique?.({
        where: { userId },
        select: { timezone: true, dayBoundary: true },
      });
      if (!timezone && pref?.timezone) {
        timezone = normalizeIanaTimezone(pref.timezone) ?? undefined;
      }
      if (!boundary && pref?.dayBoundary) {
        boundary = pref.dayBoundary;
      }
    } catch {
      // ignore on minimal mock DBs
    }
  }
  return { timezone, boundary };
}

plansRouter.get("/today", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const reqTz = (request.query.timezone as string) || undefined;
    const reqBoundary = (request.query.boundary as string) || undefined;
    const options = await resolveEffectiveDayParams(userId, reqTz, reqBoundary);
    const resolvedDate =
      (request.query.date as string) || resolveProductiveDay(new Date(), options);

    const plan = await getDayPlan(userId, resolvedDate);
    response.json(plan);
  } catch (error) {
    next(error);
  }
});

plansRouter.get("/tomorrow", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const reqTz = (request.query.timezone as string) || undefined;
    const reqBoundary = (request.query.boundary as string) || undefined;
    const options = await resolveEffectiveDayParams(userId, reqTz, reqBoundary);
    const resolvedDate =
      (request.query.date as string) || resolveTomorrowProductiveDay(new Date(), options);

    const plan = await getDayPlan(userId, resolvedDate);
    response.json(plan);
  } catch (error) {
    next(error);
  }
});

plansRouter.get("/:date", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const plan = await getDayPlan(userId, request.params.date);
    response.json(plan);
  } catch (error) {
    next(error);
  }
});

plansRouter.post("/", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const input = dailyPlanUpsertSchema.parse(request.body);
    const plan = await upsertPlan(userId, input);
    response.status(200).json(plan);
  } catch (error) {
    next(error);
  }
});

plansRouter.patch("/goals/:goalId/outcome", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const { outcome } = goalOutcomeUpdateSchema.parse(request.body);
    const goal = await updateGoalOutcome(userId, request.params.goalId, outcome);
    response.json(goal);
  } catch (error) {
    next(error);
  }
});

plansRouter.delete("/goals/:goalId", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    await deleteGoal(userId, request.params.goalId);
    response.json({ success: true });
  } catch (error) {
    next(error);
  }
});
