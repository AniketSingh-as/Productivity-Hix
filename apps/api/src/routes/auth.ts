import { Router } from "express";
import { requireAuth, userIdFrom } from "../middleware/auth";
import { isDevAuthAllowed } from "../middleware/dev-auth";
import { getDb } from "../lib/prisma";
import { authConfiguration, ensureUser } from "../services/auth/service";
import {
  createDeviceAuthorization,
  verifyDeviceAuthorization,
  exchangeDeviceToken,
  createExtensionDevToken,
} from "../services/auth/device-auth";
import {
  deviceCodeRequestSchema,
  deviceVerifySchema,
  deviceTokenRequestSchema,
} from "@repo/validation";
import { wsManager } from "../services/websocket/server";

export const authRouter: Router = Router();

authRouter.get("/providers", (_request, response) => {
  response.json(authConfiguration());
});

authRouter.get("/me", requireAuth, async (request, response, next) => {
  try {
    const user = await ensureUser(userIdFrom(request));
    response.json({
      authenticated: true,
      user: {
        id: user.id,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        createdAt: user.createdAt.toISOString(),
      },
      providers: authConfiguration().providers,
    });
  } catch (error) {
    next(error);
  }
});

// RFC 8628: Request device pairing code
authRouter.post("/device/code", async (request, response, next) => {
  try {
    const parsed = deviceCodeRequestSchema.parse(request.body);
    const result = await createDeviceAuthorization(parsed);
    response.json(result);
  } catch (error) {
    next(error);
  }
});

// User authorizes device code in Web UI
authRouter.post("/device/verify", requireAuth, async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const parsed = deviceVerifySchema.parse(request.body);
    const result = await verifyDeviceAuthorization(userId, parsed);

    // Broadcast live event over WebSocket to user's connected UI
    wsManager.broadcastToUser(userId, {
      type: "device:authorized",
      userCode: parsed.userCode,
      timestamp: new Date().toISOString(),
    });

    response.json(result);
  } catch (error) {
    next(error);
  }
});

// Desktop agent polls for token
authRouter.post("/device/token", async (request, response, next) => {
  try {
    const parsed = deviceTokenRequestSchema.parse(request.body);
    const result = await exchangeDeviceToken(parsed);

    if (result.status === 200) {
      response.json(result.credentials);
    } else {
      response.status(result.status).json({ error: result.error });
    }
  } catch (error) {
    next(error);
  }
});

// Deterministic DEV authentication for local browser extension
authRouter.post("/extension/dev-token", async (request, response, next) => {
  try {
    if (!isDevAuthAllowed()) {
      response.status(403).json({ error: "Development auth is disabled in this environment" });
      return;
    }
    const { installationId, clientName, browser } = request.body || {};
    if (!installationId || typeof installationId !== "string") {
      response.status(400).json({ error: "installationId is required" });
      return;
    }
    const credentials = await createExtensionDevToken({ installationId, clientName, browser });
    console.log(`[DEV AUTH] Generated extension device token for installation: ${installationId}`);
    response.json(credentials);
  } catch (error) {
    next(error);
  }
});

authRouter.get("/devices", requireAuth, async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const db = getDb();
    const [desktopDevices, browserInstallations] = await Promise.all([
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
        orderBy: { lastActiveAt: "desc" },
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
        orderBy: { lastActiveAt: "desc" },
      }),
    ]);

    response.json({
      desktopDevices: desktopDevices.map((d) => ({
        ...d,
        lastActiveAt: d.lastActiveAt ? d.lastActiveAt.toISOString() : null,
        createdAt: d.createdAt.toISOString(),
      })),
      browserInstallations: browserInstallations.map((b) => ({
        id: b.id,
        name: `${b.browser} extension`,
        browser: b.browser,
        version: b.extensionVersion,
        lastSeenAt: b.lastActiveAt ? b.lastActiveAt.toISOString() : null,
        lastActiveAt: b.lastActiveAt ? b.lastActiveAt.toISOString() : null,
        createdAt: b.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    next(error);
  }
});

authRouter.delete("/devices/:kind/:id", requireAuth, async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const kind = String(request.params.kind);
    const id = String(request.params.id);
    const db = getDb();

    if (kind === "desktop") {
      const deleted = await db.desktopDevice.deleteMany({
        where: { id, userId },
      });
      if (deleted.count === 0) {
        response.status(404).json({ error: "Desktop device not found" });
        return;
      }
      response.json({ revoked: true, kind, id });
      return;
    }

    if (kind === "browser") {
      const deleted = await db.browserInstallation.deleteMany({
        where: { id, userId },
      });
      if (deleted.count === 0) {
        response.status(404).json({ error: "Browser installation not found" });
        return;
      }
      response.json({ revoked: true, kind, id });
      return;
    }

    response.status(400).json({ error: "Device kind must be 'desktop' or 'browser'" });
  } catch (error) {
    next(error);
  }
});


