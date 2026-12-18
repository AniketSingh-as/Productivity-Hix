import { z } from "zod";

export const activityModalitySchema = z.enum([
  "development",
  "reading_research",
  "writing_documentation",
  "communication",
  "administration",
  "media_consumption",
  "gaming",
  "idle_away",
  "system_maintenance",
  "unknown",
]);

export const userAssignableModalitySchema = z.enum([
  "development",
  "reading_research",
  "writing_documentation",
  "communication",
  "administration",
  "media_consumption",
  "gaming",
  "system_maintenance",
  "unknown",
]);

export const semanticActivityTypeSchema = z.enum([
  "coding",
  "debugging",
  "code_review",
  "documentation",
  "research",
  "tutorial",
  "writing",
  "planning",
  "communication",
  "meeting",
  "administration",
  "media",
  "gaming",
  "idle_away",
  "unknown",
]);

export const PERMITTED_ACTIVITY_TYPES_BY_MODALITY: Record<
  z.infer<typeof activityModalitySchema>,
  readonly z.infer<typeof semanticActivityTypeSchema>[]
> = {
  development: ["coding", "debugging", "code_review"],
  reading_research: ["research", "documentation", "tutorial"],
  writing_documentation: ["writing", "planning"],
  communication: ["communication", "meeting"],
  administration: ["administration"],
  media_consumption: ["media"],
  gaming: ["gaming"],
  system_maintenance: [],
  idle_away: ["idle_away"],
  unknown: ["unknown"],
};

export const contextRelevanceSchema = z.enum([
  "DIRECT",
  "SUPPORTIVE",
  "TANGENTIAL",
  "UNRELATED",
  "UNKNOWN",
]);

export const ruleConditionSchema = z.object({
  field: z.enum(["domain", "application", "url", "path", "title"]),
  operator: z.enum(["equals", "contains", "startsWith", "regex"]).default("contains"),
  value: z.string().trim().min(1).max(300),
});

export type RuleConditionInput = z.infer<typeof ruleConditionSchema>;

export function hasNonEmptyText(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

export function validateSafeRegexPattern(pattern: string): boolean {
  if (!pattern || pattern.length > 500) return false;
  if (/(\([^)]*[+*][^)]*\)[+*{])/.test(pattern)) return false;
  try {
    new RegExp(pattern, "i");
    return true;
  } catch {
    return false;
  }
}

function escapeLiteralRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function compileSingleCondition(cond: RuleConditionInput): string {
  const v = cond.value.trim();
  switch (cond.operator) {
    case "regex":
      return v;
    case "equals": {
      if (cond.field === "domain") {
        const host = v.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
        return `^${escapeLiteralRegex(host)}$`;
      }
      return `^${escapeLiteralRegex(v)}$`;
    }
    case "startsWith": {
      if (cond.field === "path" && !v.startsWith("/")) {
        return `^/${escapeLiteralRegex(v)}`;
      }
      return `^${escapeLiteralRegex(v)}`;
    }
    case "contains":
    default:
      return escapeLiteralRegex(v);
  }
}

export function compileConditionsToRegexPatterns(conditions: readonly RuleConditionInput[]): {
  applicationPattern: string | null;
  domainPattern: string | null;
  titlePattern: string | null;
  urlPattern: string | null;
} {
  const appParts: string[] = [];
  const domParts: string[] = [];
  const titleParts: string[] = [];
  const urlParts: string[] = [];

  for (const c of conditions) {
    const pattern = compileSingleCondition(c);
    if (c.field === "application") appParts.push(pattern);
    else if (c.field === "domain") domParts.push(pattern);
    else if (c.field === "title") titleParts.push(pattern);
    else urlParts.push(pattern);
  }

  const joinParts = (parts: string[]) =>
    parts.length === 0 ? null : parts.length === 1 ? parts[0]! : parts.map((p) => `(?:${p})`).join("|");

  return {
    applicationPattern: joinParts(appParts),
    domainPattern: joinParts(domParts),
    titlePattern: joinParts(titleParts),
    urlPattern: joinParts(urlParts),
  };
}

export function isCompatibleActivityType(
  modality: z.infer<typeof activityModalitySchema> | null | undefined,
  activityType: z.infer<typeof semanticActivityTypeSchema> | null | undefined,
): boolean {
  if (!activityType) return true;
  if (!modality) return true;
  if (activityType === "unknown") return modality !== "idle_away";
  return PERMITTED_ACTIVITY_TYPES_BY_MODALITY[modality].includes(activityType);
}

const nullableTrimmedText = (maxLen: number) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.string().trim().max(maxLen).nullable().optional(),
  );

const regexPatternField = nullableTrimmedText(500);

const userActivityRuleBaseSchema = z.object({
  name: z.string().trim().min(1).max(120),
  priority: z.number().int().min(0).max(100000).default(100),
  isEnabled: z.boolean().default(true),
  applicationPattern: regexPatternField,
  domainPattern: regexPatternField,
  titlePattern: regexPatternField,
  urlPattern: regexPatternField,
  conditions: z.array(ruleConditionSchema).max(12).nullable().optional(),
  assignedModality: userAssignableModalitySchema.nullable().optional(),
  assignedActivityType: semanticActivityTypeSchema.nullable().optional(),
  assignedContext: nullableTrimmedText(200),
  defaultRelevance: contextRelevanceSchema.nullable().optional(),
});

function validateRuleCompletenessAndSafety(
  r: z.infer<typeof userActivityRuleBaseSchema> | Partial<z.infer<typeof userActivityRuleBaseSchema>>,
  ctx: z.RefinementCtx,
) {
  const hasMatcher =
    hasNonEmptyText(r.applicationPattern) ||
    hasNonEmptyText(r.domainPattern) ||
    hasNonEmptyText(r.titlePattern) ||
    hasNonEmptyText(r.urlPattern) ||
    (Array.isArray(r.conditions) && r.conditions.length > 0);

  if (!hasMatcher) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "At least one non-empty matcher pattern or condition is required",
    });
  }

  for (const [key, pattern] of [
    ["applicationPattern", r.applicationPattern],
    ["domainPattern", r.domainPattern],
    ["titlePattern", r.titlePattern],
    ["urlPattern", r.urlPattern],
  ] as const) {
    if (hasNonEmptyText(pattern) && !validateSafeRegexPattern(pattern)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [key],
        message: `Invalid or unsafe regular expression in ${key}`,
      });
    }
  }

  if (Array.isArray(r.conditions)) {
    r.conditions.forEach((c, idx) => {
      if (c.operator === "regex" && !validateSafeRegexPattern(c.value)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["conditions", idx, "value"],
          message: "Invalid or unsafe regex in condition value",
        });
      }
    });
  }

  const hasAssignment =
    r.assignedModality != null ||
    r.assignedActivityType != null ||
    hasNonEmptyText(r.assignedContext) ||
    r.defaultRelevance != null;

  if (!hasAssignment) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "At least one non-empty assignment (category, activity type, context, or relevance) is required",
    });
  }

  if (r.assignedModality == null && r.assignedActivityType != null) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["assignedActivityType"],
      message: "Select an activity category when setting a specific activity type",
    });
  } else if (!isCompatibleActivityType(r.assignedModality, r.assignedActivityType)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["assignedActivityType"],
      message: `Activity type '${r.assignedActivityType}' is not valid for category '${r.assignedModality}'`,
    });
  }
}

export const userActivityRuleCreateSchema = userActivityRuleBaseSchema.superRefine((r, ctx) => {
  validateRuleCompletenessAndSafety(r, ctx);
});

export const userActivityRuleUpdateSchema = userActivityRuleBaseSchema
  .partial()
  .superRefine((r, ctx) => {
    for (const [key, pattern] of [
      ["applicationPattern", r.applicationPattern],
      ["domainPattern", r.domainPattern],
      ["titlePattern", r.titlePattern],
      ["urlPattern", r.urlPattern],
    ] as const) {
      if (hasNonEmptyText(pattern) && !validateSafeRegexPattern(pattern)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `Invalid or unsafe regular expression in ${key}`,
        });
      }
    }
    if (Array.isArray(r.conditions)) {
      r.conditions.forEach((c, idx) => {
        if (c.operator === "regex" && !validateSafeRegexPattern(c.value)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["conditions", idx, "value"],
            message: "Invalid or unsafe regex in condition value",
          });
        }
      });
    }
  });

export const mergedUserActivityRuleSchema = userActivityRuleBaseSchema.superRefine((r, ctx) => {
  validateRuleCompletenessAndSafety(r, ctx);
});

export const rulePreviewRequestSchema = z.object({
  ruleId: z.string().min(1).max(120).optional(),
  name: z.string().trim().min(1).max(120).default("Draft rule"),
  priority: z.number().int().min(0).max(100000).default(100),
  isEnabled: z.boolean().default(true),
  applicationPattern: regexPatternField,
  domainPattern: regexPatternField,
  titlePattern: regexPatternField,
  urlPattern: regexPatternField,
  conditions: z.array(ruleConditionSchema).max(12).nullable().optional(),
  assignedModality: userAssignableModalitySchema.nullable().optional(),
  assignedActivityType: semanticActivityTypeSchema.nullable().optional(),
  assignedContext: nullableTrimmedText(200),
  defaultRelevance: contextRelevanceSchema.nullable().optional(),
  lookbackDays: z.number().int().min(1).max(30).default(14),
});

export const catalogExceptionUpdateSchema = z.object({
  disabled: z.boolean(),
});

export const userOverrideCreateSchema = z.object({
  targetTimeWindowStart: z.string().datetime(),
  targetTimeWindowEnd: z.string().datetime(),
  targetApplication: z.string().min(1).max(200),
  targetClaimFamily: z.enum(["CLASSIFICATION", "INTENT_ASSOCIATION"]).default("CLASSIFICATION"),
  targetClaimType: z.enum(["MODALITY_PRIMARY", "TOPIC_CONTEXT", "INFERRED_BEHAVIOR"]),
  overriddenValue: z.string().min(1).max(200),
  reason: z.string().max(1000).optional(),
});

export const atomicOverrideCorrectionSchema = z
  .object({
    targetTimeWindowStart: z.string().datetime(),
    targetTimeWindowEnd: z.string().datetime(),
    targetApplication: z.string().trim().min(1).max(200),
    assignedModality: userAssignableModalitySchema.optional(),
    assignedActivityType: semanticActivityTypeSchema.nullable().optional(),
    assignedContext: nullableTrimmedText(200),
    reason: z.string().trim().max(1000).optional(),
  })
  .superRefine((v, ctx) => {
    const startMs = Date.parse(v.targetTimeWindowStart);
    const endMs = Date.parse(v.targetTimeWindowEnd);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["targetTimeWindowEnd"],
        message: "Correction window end must be strictly after start",
      });
    }
    if (
      v.assignedModality === undefined &&
      v.assignedActivityType === undefined &&
      v.assignedContext === undefined
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "At least one correction field must be provided",
      });
    }
    if (
      v.assignedModality != null &&
      v.assignedActivityType != null &&
      !isCompatibleActivityType(v.assignedModality, v.assignedActivityType)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["assignedActivityType"],
        message: `Activity type '${v.assignedActivityType}' is not valid for category '${v.assignedModality}'`,
      });
    }
  });

export const attributionTaskLinkCreateSchema = z
  .object({
    targetTimeWindowStart: z.string().datetime(),
    targetTimeWindowEnd: z.string().datetime(),
    targetApplication: z.string().trim().max(200).optional(),
    taskId: z.string().trim().min(1).max(120),
    workSessionId: z.string().trim().min(1).max(120).nullable().optional(),
    reason: z.string().trim().max(1000).optional(),
  })
  .superRefine((v, ctx) => {
    const startMs = Date.parse(v.targetTimeWindowStart);
    const endMs = Date.parse(v.targetTimeWindowEnd);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["targetTimeWindowEnd"],
        message: "Task attribution window end must be strictly after start",
      });
    }
  });

export const attributionTaskLinkDeleteSchema = z.object({
  id: z.string().trim().min(1).max(120).optional(),
  targetTimeWindowStart: z.string().datetime().optional(),
  targetTimeWindowEnd: z.string().datetime().optional(),
  taskId: z.string().trim().min(1).max(120).optional(),
});

export const gapExplanationReasonCodeSchema = z.enum([
  "AFK",
  "OFFLINE_WORK",
  "MEETING",
  "BREAK",
  "SLEEP",
  "COMMUTE",
  "DEVICE_OFF",
  "PRIVACY_PAUSED",
  "OTHER",
]);

export const gapExplanationCreateSchema = z
  .object({
    gapId: z.string().trim().min(1).max(120).optional(),
    startTime: z.string().datetime(),
    endTime: z.string().datetime(),
    reasonCode: gapExplanationReasonCodeSchema,
    note: nullableTrimmedText(1000),
    goalId: z.string().trim().min(1).max(120).nullable().optional(),
  })
  .superRefine((v, ctx) => {
    const startMs = Date.parse(v.startTime);
    const endMs = Date.parse(v.endTime);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endTime"],
        message: "Gap explanation endTime must be strictly after startTime",
      });
    }
  });

export type UserActivityRuleCreateInput = z.infer<typeof userActivityRuleCreateSchema>;
export type UserActivityRuleUpdateInput = z.infer<typeof userActivityRuleUpdateSchema>;
export type RulePreviewRequestInput = z.infer<typeof rulePreviewRequestSchema>;
export type CatalogExceptionUpdateInput = z.infer<typeof catalogExceptionUpdateSchema>;
export type UserOverrideCreateInput = z.infer<typeof userOverrideCreateSchema>;
export type AtomicOverrideCorrectionInput = z.infer<typeof atomicOverrideCorrectionSchema>;
export type AttributionTaskLinkCreateInput = z.infer<typeof attributionTaskLinkCreateSchema>;
export type AttributionTaskLinkDeleteInput = z.infer<typeof attributionTaskLinkDeleteSchema>;
export type GapExplanationCreateInput = z.infer<typeof gapExplanationCreateSchema>;
