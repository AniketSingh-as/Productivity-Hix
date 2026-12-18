import { Router } from "express";
import { ZodError } from "zod";
import {
  atomicOverrideCorrectionSchema,
  catalogExceptionUpdateSchema,
  compileConditionsToRegexPatterns,
  mergedUserActivityRuleSchema,
  rulePreviewRequestSchema,
  userActivityRuleCreateSchema,
  userActivityRuleUpdateSchema,
  userOverrideCreateSchema,
} from "@repo/validation";
import {
  ACTIVITY_FAMILY_DEFINITIONS,
  ACTIVITY_FAMILY_ORDER,
  PERMITTED_TYPES_BY_FAMILY,
  buildProjectionInputFromDbRows,
  getSystemCatalog,
  isPrismaMissingSchemaError,
  previewRuleAgainstObservations,
  type ClassificationRuleRow,
  type SemanticActivityType,
} from "@repo/analytics";
import type { ActivityModality, ContextRelevance } from "@repo/types";
import { requireAuth, userIdFrom } from "../middleware/auth";
import { getDb } from "../lib/prisma";
import {
  emitGlobalRuleChangedTx,
  emitOverrideRuleChangedTx,
} from "../services/activity/timeline-invalidation";

export const activityRulesRouter: Router = Router();

activityRulesRouter.use(requireAuth);

const BASE_RULE_SELECT = {
  id: true,
  userId: true,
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
  createdAt: true,
  updatedAt: true,
} as const;

const FULL_RULE_SELECT = {
  ...BASE_RULE_SELECT,
  assignedActivityType: true,
  conditionJson: true,
} as const;

async function findManyRulesSafe(db: any, userId: string, enabledOnly = false) {
  const where = enabledOnly ? { userId, isEnabled: true } : { userId };
  const orderBy = [{ priority: "asc" as const }, { createdAt: "asc" as const }];
  try {
    return await db.userActivityRule.findMany({
      where,
      orderBy,
      select: FULL_RULE_SELECT,
    });
  } catch (err) {
    if (!isPrismaMissingSchemaError(err)) throw err;
    return await db.userActivityRule.findMany({
      where,
      orderBy,
      select: BASE_RULE_SELECT,
    });
  }
}

async function findFirstRuleSafe(db: any, id: string, userId: string) {
  try {
    return await db.userActivityRule.findFirst({
      where: { id, userId },
      select: FULL_RULE_SELECT,
    });
  } catch (err) {
    if (!isPrismaMissingSchemaError(err)) throw err;
    return await db.userActivityRule.findFirst({
      where: { id, userId },
      select: BASE_RULE_SELECT,
    });
  }
}

async function getDisabledSystemRuleIdsSafe(db: any, userId: string): Promise<string[]> {
  if (typeof db.userSystemRuleException?.findMany !== "function") return [];
  try {
    const rows = await db.userSystemRuleException.findMany({
      where: { userId, disabled: true },
      select: { systemRuleId: true },
    });
    return rows.map((r: { systemRuleId: string }) => r.systemRuleId);
  } catch (err) {
    if (!isPrismaMissingSchemaError(err)) throw err;
    return [];
  }
}

activityRulesRouter.get("/rules", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const rules = await findManyRulesSafe(getDb(), userId, false);
    response.json({ rules });
  } catch (error) {
    next(error);
  }
});

activityRulesRouter.post("/rules", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const input = userActivityRuleCreateSchema.parse(request.body);
    const compiled =
      input.conditions && input.conditions.length > 0
        ? compileConditionsToRegexPatterns(input.conditions)
        : null;

    const applicationPattern = input.applicationPattern ?? compiled?.applicationPattern ?? null;
    const domainPattern = input.domainPattern ?? compiled?.domainPattern ?? null;
    const titlePattern = input.titlePattern ?? compiled?.titlePattern ?? null;
    const urlPattern = input.urlPattern ?? compiled?.urlPattern ?? null;

    const correlationId =
      (request.headers["x-correlation-id"] as string) ||
      `corr-rule-${Date.now()}-${Math.random().toString(36).substring(7)}`;

    const rule = await getDb().$transaction(async (tx) => {
      let created;
      try {
        created = await tx.userActivityRule.create({
          data: {
            userId,
            name: input.name,
            priority: input.priority,
            isEnabled: input.isEnabled,
            applicationPattern,
            domainPattern,
            titlePattern,
            urlPattern,
            assignedModality: input.assignedModality ?? null,
            assignedActivityType: input.assignedActivityType ?? null,
            assignedContext: input.assignedContext ?? null,
            defaultRelevance: input.defaultRelevance ?? null,
            conditionJson: input.conditions ? (input.conditions as never) : undefined,
          },
          select: FULL_RULE_SELECT,
        });
      } catch (err) {
        if (!isPrismaMissingSchemaError(err)) throw err;
        created = await tx.userActivityRule.create({
          data: {
            userId,
            name: input.name,
            priority: input.priority,
            isEnabled: input.isEnabled,
            applicationPattern,
            domainPattern,
            titlePattern,
            urlPattern,
            assignedModality: input.assignedModality ?? null,
            assignedContext: input.assignedContext ?? null,
            defaultRelevance: input.defaultRelevance ?? null,
          },
          select: BASE_RULE_SELECT,
        });
      }

      await emitGlobalRuleChangedTx(tx, { userId, correlationId });
      return created;
    });

    response.status(201).json({ rule });
  } catch (error) {
    next(error);
  }
});

activityRulesRouter.patch("/rules/:id", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const input = userActivityRuleUpdateSchema.parse(request.body);
    const correlationId =
      (request.headers["x-correlation-id"] as string) ||
      `corr-rule-${Date.now()}-${Math.random().toString(36).substring(7)}`;

    const outcome = await getDb().$transaction(async (tx) => {
      const existing = await findFirstRuleSafe(tx, request.params.id, userId);
      if (!existing) {
        return { notFound: true as const, rule: null };
      }

      const compiled =
        input.conditions !== undefined
          ? input.conditions && input.conditions.length > 0
            ? compileConditionsToRegexPatterns(input.conditions)
            : { applicationPattern: null, domainPattern: null, titlePattern: null, urlPattern: null }
          : null;

      const patchPatterns = {
        ...(input.applicationPattern !== undefined
          ? { applicationPattern: input.applicationPattern }
          : compiled
            ? { applicationPattern: compiled.applicationPattern }
            : {}),
        ...(input.domainPattern !== undefined
          ? { domainPattern: input.domainPattern }
          : compiled
            ? { domainPattern: compiled.domainPattern }
            : {}),
        ...(input.titlePattern !== undefined
          ? { titlePattern: input.titlePattern }
          : compiled
            ? { titlePattern: compiled.titlePattern }
            : {}),
        ...(input.urlPattern !== undefined
          ? { urlPattern: input.urlPattern }
          : compiled
            ? { urlPattern: compiled.urlPattern }
            : {}),
      };

      const isFullDbRow = Object.prototype.hasOwnProperty.call(existing, "applicationPattern");
      const touchesSemanticsOrMatchers =
        input.applicationPattern !== undefined ||
        input.domainPattern !== undefined ||
        input.titlePattern !== undefined ||
        input.urlPattern !== undefined ||
        input.conditions !== undefined ||
        input.assignedModality !== undefined ||
        input.assignedActivityType !== undefined ||
        input.assignedContext !== undefined ||
        input.defaultRelevance !== undefined;

      if (isFullDbRow || touchesSemanticsOrMatchers) {
        const mergedCandidate = {
          name: input.name ?? existing.name ?? "Rule",
          priority: input.priority ?? existing.priority ?? 100,
          isEnabled: input.isEnabled ?? existing.isEnabled ?? true,
          applicationPattern:
            patchPatterns.applicationPattern !== undefined
              ? patchPatterns.applicationPattern
              : existing.applicationPattern ?? null,
          domainPattern:
            patchPatterns.domainPattern !== undefined
              ? patchPatterns.domainPattern
              : existing.domainPattern ?? null,
          titlePattern:
            patchPatterns.titlePattern !== undefined
              ? patchPatterns.titlePattern
              : existing.titlePattern ?? null,
          urlPattern:
            patchPatterns.urlPattern !== undefined
              ? patchPatterns.urlPattern
              : existing.urlPattern ?? null,
          conditions:
            input.conditions !== undefined ? input.conditions : existing.conditionJson ?? null,
          assignedModality:
            input.assignedModality !== undefined
              ? input.assignedModality
              : existing.assignedModality ?? null,
          assignedActivityType:
            input.assignedActivityType !== undefined
              ? input.assignedActivityType
              : existing.assignedActivityType ?? null,
          assignedContext:
            input.assignedContext !== undefined
              ? input.assignedContext
              : existing.assignedContext ?? null,
          defaultRelevance:
            input.defaultRelevance !== undefined
              ? input.defaultRelevance
              : existing.defaultRelevance ?? null,
        };
        mergedUserActivityRuleSchema.parse(mergedCandidate);
      }

      const updateDataBase = {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
        ...patchPatterns,
        ...(input.assignedModality !== undefined ? { assignedModality: input.assignedModality } : {}),
        ...(input.assignedContext !== undefined ? { assignedContext: input.assignedContext } : {}),
        ...(input.defaultRelevance !== undefined ? { defaultRelevance: input.defaultRelevance } : {}),
      };

      let updated;
      try {
        updated = await tx.userActivityRule.update({
          where: { id: existing.id },
          data: {
            ...updateDataBase,
            ...(input.assignedActivityType !== undefined
              ? { assignedActivityType: input.assignedActivityType }
              : {}),
            ...(input.conditions !== undefined
              ? { conditionJson: (input.conditions ?? null) as never }
              : {}),
          },
          select: FULL_RULE_SELECT,
        });
      } catch (err) {
        if (!isPrismaMissingSchemaError(err)) throw err;
        updated = await tx.userActivityRule.update({
          where: { id: existing.id },
          data: updateDataBase,
          select: BASE_RULE_SELECT,
        });
      }

      await emitGlobalRuleChangedTx(tx, { userId, correlationId });
      return { notFound: false as const, rule: updated };
    });

    if (outcome.notFound) {
      response.status(404).json({ error: "Rule not found" });
      return;
    }

    response.json({ rule: outcome.rule });
  } catch (error) {
    if (error instanceof ZodError) {
      response.status(400).json({ error: error.issues[0]?.message ?? "Invalid rule update", issues: error.issues });
      return;
    }
    next(error);
  }
});

activityRulesRouter.delete("/rules/:id", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const correlationId =
      (request.headers["x-correlation-id"] as string) ||
      `corr-rule-${Date.now()}-${Math.random().toString(36).substring(7)}`;

    const existing = await findFirstRuleSafe(getDb(), request.params.id, userId);
    if (!existing) {
      response.status(404).json({ error: "Rule not found" });
      return;
    }

    await getDb().$transaction(async (tx) => {
      await tx.userActivityRule.delete({ where: { id: existing.id } });
      await emitGlobalRuleChangedTx(tx, { userId, correlationId });
    });

    response.json({ deleted: true });
  } catch (error) {
    next(error);
  }
});

activityRulesRouter.post("/rules/preview", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const input = rulePreviewRequestSchema.parse(request.body);
    const compiled =
      input.conditions && input.conditions.length > 0
        ? compileConditionsToRegexPatterns(input.conditions)
        : null;

    const candidateRule: ClassificationRuleRow = {
      id: input.ruleId ?? "__draft_preview__",
      name: input.name,
      priority: input.priority,
      isEnabled: input.isEnabled,
      applicationPattern: input.applicationPattern ?? compiled?.applicationPattern ?? null,
      domainPattern: input.domainPattern ?? compiled?.domainPattern ?? null,
      titlePattern: input.titlePattern ?? compiled?.titlePattern ?? null,
      urlPattern: input.urlPattern ?? compiled?.urlPattern ?? null,
      assignedModality: (input.assignedModality as ActivityModality | null) ?? null,
      assignedActivityType: (input.assignedActivityType as SemanticActivityType | null) ?? null,
      assignedContext: input.assignedContext ?? null,
      defaultRelevance: (input.defaultRelevance as ContextRelevance | null) ?? null,
    };

    const hasMatcher =
      Boolean(candidateRule.applicationPattern) ||
      Boolean(candidateRule.domainPattern) ||
      Boolean(candidateRule.titlePattern) ||
      Boolean(candidateRule.urlPattern);

    if (!hasMatcher) {
      response.json({ matchedCount: 0, changedCount: 0, samples: [] });
      return;
    }

    const db = getDb();
    const lookbackStart = new Date(Date.now() - input.lookbackDays * 24 * 60 * 60 * 1000);
    const [rawActivities, existingDbRules, disabledSystemRuleIds] = await Promise.all([
      typeof db.normalizedActivity?.findMany === "function"
        ? db.normalizedActivity.findMany({
            where: {
              userId,
              timestamp: { gte: lookbackStart },
              duration: { gt: 0 },
            },
            orderBy: [{ timestamp: "desc" }],
            take: 1500,
            select: {
              id: true,
              timestamp: true,
              duration: true,
              source: true,
              watcher: true,
              data: true,
            },
          })
        : Promise.resolve([]),
      findManyRulesSafe(db, userId, true),
      getDisabledSystemRuleIdsSafe(db, userId),
    ]);

    const mapped = buildProjectionInputFromDbRows({
      dateStr: new Date().toISOString().slice(0, 10),
      timezone: "UTC",
      dayStartMs: lookbackStart.getTime(),
      dayEndMs: Date.now(),
      rawActivities,
      rawRules: existingDbRules,
      disabledSystemRuleIds,
    });

    const obsList = mapped.observations.map((o) => ({
      id: o.id,
      startTime: new Date(o.timestampMs).toISOString(),
      application: o.application,
      title: o.title,
      domain: o.domain,
      url: o.sanitizedUrl,
      isAfk: o.isAfk,
      source: o.source,
    }));

    const preview = previewRuleAgainstObservations(
      candidateRule,
      obsList,
      mapped.rules ?? [],
      disabledSystemRuleIds,
    );

    response.json(preview);
  } catch (error) {
    if (error instanceof ZodError) {
      response.status(400).json({ error: error.issues[0]?.message ?? "Invalid preview payload" });
      return;
    }
    next(error);
  }
});

activityRulesRouter.get("/catalog", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const db = getDb() as any;
    const fallbackCatalog = getSystemCatalog();

    let entries = fallbackCatalog.entries;
    let version = fallbackCatalog.version;
    let taxonomy = ACTIVITY_FAMILY_ORDER.map((id) => ACTIVITY_FAMILY_DEFINITIONS[id]);

    if (typeof db.systemCatalogRule?.findMany === "function") {
      try {
        const dbRules = await db.systemCatalogRule.findMany({
          orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
        });
        if (Array.isArray(dbRules) && dbRules.length > 0) {
          version = dbRules[0]?.catalogVersion ?? fallbackCatalog.version;
          entries = dbRules.map((row: any) => ({
            id: row.id,
            order: row.sortOrder,
            field: row.matchField === "app" ? "app" : "host",
            value: row.matchValue,
            path: row.pathPattern ?? null,
            title: row.titlePattern ?? null,
            family: row.family,
            group: row.groupName,
            type: row.activityType,
            context: row.contextLabel ?? null,
          }));
        }
      } catch (err) {
        if (!isPrismaMissingSchemaError(err)) throw err;
      }
    }

    if (typeof db.activityCategory?.findMany === "function") {
      try {
        const dbCategories = await db.activityCategory.findMany({
          orderBy: { sortOrder: "asc" },
        });
        if (Array.isArray(dbCategories) && dbCategories.length > 0) {
          taxonomy = dbCategories.map((cat: any) => ({
            id: cat.id,
            label: cat.label,
            shortLabel: cat.shortLabel,
            description: cat.description,
            permittedTypes: cat.permittedTypes ?? [],
            colorDark: cat.colorDark,
            colorLight: cat.colorLight,
            subtleBgDark: cat.subtleBgDark,
            subtleBgLight: cat.subtleBgLight,
            sensorManaged: Boolean(cat.sensorManaged),
          }));
        }
      } catch (err) {
        if (!isPrismaMissingSchemaError(err)) throw err;
      }
    }

    const disabledIds = new Set(await getDisabledSystemRuleIdsSafe(db, userId));
    const searchQ =
      typeof request.query.search === "string" ? request.query.search.trim().toLowerCase() : "";
    const familyQ =
      typeof request.query.family === "string" ? request.query.family.trim().toLowerCase() : "";

    const filtered = entries.filter((entry) => {
      if (familyQ && familyQ !== "all" && entry.family !== familyQ) return false;
      if (searchQ) {
        const hay = `${entry.id} ${entry.value} ${entry.group} ${entry.context ?? ""} ${entry.path ?? ""} ${entry.title ?? ""}`.toLowerCase();
        if (!hay.includes(searchQ)) return false;
      }
      return true;
    });

    response.json({
      version,
      totalCount: entries.length,
      entries: filtered.map((entry) => ({
        ...entry,
        disabled: disabledIds.has(entry.id),
      })),
      taxonomy,
      permittedTypesByFamily: PERMITTED_TYPES_BY_FAMILY,
    });
  } catch (error) {
    next(error);
  }
});

activityRulesRouter.put("/catalog/:catalogRuleId/exception", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const { catalogRuleId } = request.params;
    const { disabled } = catalogExceptionUpdateSchema.parse(request.body);

    const catalog = getSystemCatalog();
    const existsInCatalog = catalog.entries.some((e) => e.id === catalogRuleId);
    if (!existsInCatalog) {
      response.status(404).json({ error: "Built-in catalog rule not found" });
      return;
    }

    const correlationId =
      (request.headers["x-correlation-id"] as string) ||
      `corr-cat-${Date.now()}-${Math.random().toString(36).substring(7)}`;

    const db = getDb() as any;
    if (typeof db.$transaction !== "function" || typeof db.userSystemRuleException?.upsert !== "function") {
      response.status(503).json({ error: "Catalog exception storage unavailable" });
      return;
    }

    try {
      await db.$transaction(async (tx: any) => {
        if (disabled) {
          await tx.userSystemRuleException.upsert({
            where: { userId_systemRuleId: { userId, systemRuleId: catalogRuleId } },
            create: { userId, systemRuleId: catalogRuleId, disabled: true },
            update: { disabled: true },
          });
        } else if (typeof tx.userSystemRuleException.deleteMany === "function") {
          await tx.userSystemRuleException.deleteMany({
            where: { userId, systemRuleId: catalogRuleId },
          });
        } else {
          await tx.userSystemRuleException.upsert({
            where: { userId_systemRuleId: { userId, systemRuleId: catalogRuleId } },
            create: { userId, systemRuleId: catalogRuleId, disabled: false },
            update: { disabled: false },
          });
        }

        await emitGlobalRuleChangedTx(tx, { userId, correlationId });
      });
    } catch (err) {
      if (isPrismaMissingSchemaError(err)) {
        response.status(503).json({
          error: "Catalog rule exception table is pending database migration",
        });
        return;
      }
      throw err;
    }

    response.json({ systemRuleId: catalogRuleId, disabled });
  } catch (error) {
    if (error instanceof ZodError) {
      response.status(400).json({ error: error.issues[0]?.message ?? "Invalid payload" });
      return;
    }
    next(error);
  }
});

activityRulesRouter.get("/overrides", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const overrides = await getDb().userActivityOverride.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    response.json({ overrides });
  } catch (error) {
    next(error);
  }
});

activityRulesRouter.post("/overrides", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const input = userOverrideCreateSchema.parse(request.body);
    const start = new Date(input.targetTimeWindowStart);
    const end = new Date(input.targetTimeWindowEnd);
    if (end.getTime() <= start.getTime()) {
      response.status(400).json({ error: "targetTimeWindowEnd must be after targetTimeWindowStart" });
      return;
    }

    const correlationId =
      (request.headers["x-correlation-id"] as string) ||
      `corr-override-${Date.now()}-${Math.random().toString(36).substring(7)}`;

    const override = await getDb().$transaction(async (tx) => {
      const created = await tx.userActivityOverride.create({
        data: {
          userId,
          targetTimeWindowStart: start,
          targetTimeWindowEnd: end,
          targetApplication: input.targetApplication,
          targetClaimFamily: input.targetClaimFamily,
          targetClaimType: input.targetClaimType,
          overriddenValue: input.overriddenValue,
          reason: input.reason ?? null,
        },
      });

      await emitOverrideRuleChangedTx(tx, {
        userId,
        correlationId,
        start,
        end,
      });

      return created;
    });

    response.status(201).json({ override });
  } catch (error) {
    next(error);
  }
});

activityRulesRouter.post("/overrides/atomic", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const input = atomicOverrideCorrectionSchema.parse(request.body);
    const start = new Date(input.targetTimeWindowStart);
    const end = new Date(input.targetTimeWindowEnd);

    const correlationId =
      (request.headers["x-correlation-id"] as string) ||
      `corr-atomic-override-${Date.now()}-${Math.random().toString(36).substring(7)}`;

    const createdOverrides = await getDb().$transaction(async (tx) => {
      const items = [];
      const reason = input.reason ?? "User timeline block correction";

      if (input.assignedModality !== undefined) {
        items.push(
          await tx.userActivityOverride.create({
            data: {
              userId,
              targetTimeWindowStart: start,
              targetTimeWindowEnd: end,
              targetApplication: input.targetApplication,
              targetClaimFamily: "CLASSIFICATION",
              targetClaimType: "MODALITY_PRIMARY",
              overriddenValue: input.assignedModality,
              reason,
            },
          }),
        );
      }

      if (input.assignedActivityType !== undefined && input.assignedActivityType !== null) {
        items.push(
          await tx.userActivityOverride.create({
            data: {
              userId,
              targetTimeWindowStart: start,
              targetTimeWindowEnd: end,
              targetApplication: input.targetApplication,
              targetClaimFamily: "CLASSIFICATION",
              targetClaimType: "INFERRED_BEHAVIOR",
              overriddenValue: input.assignedActivityType,
              reason,
            },
          }),
        );
      }

      if (input.assignedContext !== undefined) {
        if (input.assignedContext === null) {
          await tx.userActivityOverride.deleteMany({
            where: {
              userId,
              targetTimeWindowStart: start,
              targetTimeWindowEnd: end,
              targetApplication: input.targetApplication,
              targetClaimFamily: "INTENT_ASSOCIATION",
              targetClaimType: "TOPIC_CONTEXT",
              associatedTaskId: null,
            },
          });
        } else {
          items.push(
            await tx.userActivityOverride.create({
              data: {
                userId,
                targetTimeWindowStart: start,
                targetTimeWindowEnd: end,
                targetApplication: input.targetApplication,
                targetClaimFamily: "INTENT_ASSOCIATION",
                targetClaimType: "TOPIC_CONTEXT",
                overriddenValue: input.assignedContext,
                reason,
              },
            }),
          );
        }
      }

      await emitOverrideRuleChangedTx(tx, {
        userId,
        correlationId,
        start,
        end,
      });

      return items;
    });

    response.status(201).json({ overrides: createdOverrides });
  } catch (error) {
    if (error instanceof ZodError) {
      response.status(400).json({ error: error.issues[0]?.message ?? "Invalid correction payload" });
      return;
    }
    next(error);
  }
});

activityRulesRouter.delete("/overrides/:id", async (request, response, next) => {
  try {
    const userId = userIdFrom(request);
    const correlationId =
      (request.headers["x-correlation-id"] as string) ||
      `corr-override-${Date.now()}-${Math.random().toString(36).substring(7)}`;

    const existing = await getDb().userActivityOverride.findFirst({
      where: { id: request.params.id, userId },
      select: { id: true, targetTimeWindowStart: true, targetTimeWindowEnd: true },
    });
    if (!existing) {
      response.status(404).json({ error: "Override not found" });
      return;
    }

    await getDb().$transaction(async (tx) => {
      await tx.userActivityOverride.delete({ where: { id: existing.id } });
      await emitOverrideRuleChangedTx(tx, {
        userId,
        correlationId,
        start: existing.targetTimeWindowStart,
        end: existing.targetTimeWindowEnd,
      });
    });

    response.json({ deleted: true });
  } catch (error) {
    next(error);
  }
});
