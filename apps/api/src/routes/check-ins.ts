import { Router } from "express";
import {
  checkInCreateSchema,
  checkInUpdateSchema,
  promptEventCreateSchema,
  promptEventResolveSchema,
} from "@repo/validation";
import { requireAuth, userIdFrom } from "../middleware/auth";
import {
  amendCheckIn,
  createCheckIn,
  deliverPromptEvent,
  listCheckInAmendments,
  listCheckIns,
  getCheckInPatterns,
  resolvePromptEvent,
} from "../services/check-ins/service";
import { wsManager } from "../services/websocket/server";

export const checkInsRouter: Router = Router();
checkInsRouter.use(requireAuth);

checkInsRouter.get("/", async (request, response, next) => {
  try {
    const before = typeof request.query.before === "string" ? request.query.before : undefined;
    const limitRaw = typeof request.query.limit === "string" ? Number(request.query.limit) : undefined;
    const limit = limitRaw !== undefined && Number.isFinite(limitRaw) ? limitRaw : undefined;

    // Cap honesty (rule 11): the default cap stays 50, but when a page is
    // full the cursor to continue from is exposed in a response header —
    // clients satisfied with 50 rows are unaffected; nobody silently
    // disappears behind the cap.
    const items = await listCheckIns(userIdFrom(request), undefined, { before, limit });
    if (items.length >= (limit ?? 50)) {
      const last = items[items.length - 1];
      if (last) response.setHeader("x-next-cursor", `${last.createdAt}|${last.id}`);
    }
    response.json(items);
  } catch (error) {
    next(error);
  }
});

checkInsRouter.get("/patterns", async (request, response, next) => {
  try {
    response.json(await getCheckInPatterns(userIdFrom(request)));
  } catch (error) {
    next(error);
  }
});

// Reflection prompt lifecycle (rule 6 + DR-5): delivery + resolution records.
// Declared before the /:id routes so path segments never shadow them.
checkInsRouter.post("/prompt-events", async (request, response, next) => {
  try {
    const parsed = promptEventCreateSchema.parse(request.body);
    const promptEvent = await deliverPromptEvent(userIdFrom(request), parsed);
    response.status(201).json(promptEvent);
  } catch (error) {
    next(error);
  }
});

checkInsRouter.post("/prompt-events/:id/resolve", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const parsed = promptEventResolveSchema.parse(request.body);
    const promptEvent = await resolvePromptEvent(userId, request.params.id, parsed);
    response.json(promptEvent);
  } catch (error) {
    next(error);
  }
});

checkInsRouter.get("/:id/amendments", async (request, response, next) => {
  try {
    response.json(await listCheckInAmendments(userIdFrom(request), request.params.id));
  } catch (error) {
    next(error);
  }
});

checkInsRouter.patch("/:id", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const parsed = checkInUpdateSchema.parse(request.body);
    const checkIn = await amendCheckIn(userId, request.params.id, parsed);

    // Presentation broadcast to live Web UI (mirrors checkin:created)
    wsManager.broadcastToUser(userId, {
      type: "checkin:amended",
      checkIn,
      timestamp: new Date().toISOString(),
    });

    response.json(checkIn);
  } catch (error) {
    next(error);
  }
});

checkInsRouter.post("/", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const parsed = checkInCreateSchema.parse(request.body);
    const checkIn = await createCheckIn(userId, parsed);

    // Presentation broadcast to live Web UI
    wsManager.broadcastToUser(userId, {
      type: "checkin:created",
      checkIn,
      timestamp: new Date().toISOString(),
    });

    response.status(201).json(checkIn);
  } catch (error) {
    next(error);
  }
});
