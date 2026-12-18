import { Router } from "express";
import { deriveSessions } from "@repo/analytics";
import { normalizeIanaTimezone } from "@repo/types";
import { activityRangeSchema } from "@repo/validation";
import { requireAuth, userIdFrom } from "../middleware/auth";
import {
  activityInRange,
  activitySummary,
  syncActivity,
  localDayRange,
  productiveDayRange,
  resolveUserDaySchedule,
  getTimelineForDay,
  getRecentActivityProjection,
} from "../services/activity/service";

export const activityRouter: Router = Router();
activityRouter.use(requireAuth);

activityRouter.get("/timeline", async (request, response, next) => {
  try {
    const dateStr = typeof request.query.date === "string" ? request.query.date : undefined;
    const rawTz = typeof request.query.timezone === "string" ? request.query.timezone : undefined;
    const timezone = normalizeIanaTimezone(rawTz) ?? undefined;
    response.json(await getTimelineForDay(userIdFrom(request), dateStr, timezone));
  } catch (error) {
    next(error);
  }
});

activityRouter.get("/timeline/day/:date", async (request, response, next) => {
  try {
    const dateStr = request.params.date;
    const rawTz = typeof request.query.timezone === "string" ? request.query.timezone : undefined;
    const timezone = normalizeIanaTimezone(rawTz) ?? undefined;
    response.json(await getTimelineForDay(userIdFrom(request), dateStr, timezone));
  } catch (error) {
    next(error);
  }
});

activityRouter.get("/recent", async (request, response, next) => {
  try {
    const limitRaw = typeof request.query.limit === "string" ? Number.parseInt(request.query.limit, 10) : 3;
    const limit = Number.isFinite(limitRaw) ? limitRaw : 3;
    response.json(await getRecentActivityProjection(userIdFrom(request), { limit }));
  } catch (error) {
    next(error);
  }
});

activityRouter.get("/today", async (request, response, next) => {
  try {
    const timezone = normalizeIanaTimezone((request.query.timezone as string) || undefined) ?? undefined;
    const date = (request.query.date as string) || undefined;
    const range = localDayRange(date, timezone);
    response.json(await activityInRange(userIdFrom(request), range.from, range.to));
  } catch (error) {
    next(error);
  }
});

activityRouter.get("/range", async (request, response, next) => {
  try {
    const range = activityRangeSchema.parse(request.query);
    response.json(await activityInRange(userIdFrom(request), range.from, range.to));
  } catch (error) {
    next(error);
  }
});

activityRouter.get("/summary", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    if (request.query.from && request.query.to) {
      const range = activityRangeSchema.parse(request.query);
      response.json(await activitySummary(userId, range.from, range.to));
      return;
    }

    const reqTz = (request.query.timezone as string) || undefined;
    const reqBoundary = (request.query.boundary as string) || undefined;
    const date = (request.query.date as string) || undefined;
    const schedule = await resolveUserDaySchedule(userId, reqTz, reqBoundary);
    const range = productiveDayRange(date, schedule.timezone, schedule.boundary);
    response.json(await activitySummary(userId, range.from, range.to));
  } catch (error) {
    next(error);
  }
});

activityRouter.get("/sessions", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const reqTz = (request.query.timezone as string) || undefined;
    const date = (request.query.date as string) || undefined;
    const range =
      request.query.from && request.query.to
        ? activityRangeSchema.parse(request.query)
        : localDayRange(date, normalizeIanaTimezone(reqTz) ?? undefined);
    const events = await activityInRange(userId, range.from, range.to);
    response.json(deriveSessions(events));
  } catch (error) {
    next(error);
  }
});

activityRouter.get("/sync", async (request, response, next) => {
  try {
    response.json(await syncActivity(userIdFrom(request)));
  } catch (error) {
    next(error);
  }
});

activityRouter.post("/sync", async (request, response, next) => {
  try {
    request.log.info("Activity sync requested");
    response.json(await syncActivity(userIdFrom(request)));
  } catch (error) {
    next(error);
  }
});
