import { Router } from "express";
import { requireAuth, userIdFrom } from "../middleware/auth";
import { dailyAnalytics } from "../services/analytics/service";

export const analyticsRouter: Router = Router();
analyticsRouter.use(requireAuth);

// NOTE (C-17 audit trail): the router-level `assertDuckDBReady` gate was
// removed — `dailyAnalytics` is Postgres-only (see commit 713afae, the
// canonical DuckDB de-gating path). A stale 503 gate must not shadow a
// working data path. If a future route here needs DuckDB, attach the
// gate to that concrete route only.

analyticsRouter.get("/daily", async (request, response, next) => {
  try {
    const date = (request.query.date as string) || undefined;
    const timezone = (request.query.timezone as string) || undefined;
    response.json(await dailyAnalytics(userIdFrom(request), date, timezone));
  } catch (error) {
    next(error);
  }
});
