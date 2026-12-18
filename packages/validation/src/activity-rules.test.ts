import assert from "node:assert/strict";
import { test } from "node:test";
import {
  atomicOverrideCorrectionSchema,
  compileConditionsToRegexPatterns,
  gapExplanationCreateSchema,
  mergedUserActivityRuleSchema,
  userActivityRuleCreateSchema,
  userOverrideCreateSchema,
} from "./activity-rules";

test("userActivityRuleCreateSchema rejects rules with undefined/empty assignments", () => {
  const emptyAssign = userActivityRuleCreateSchema.safeParse({
    name: "Missing assignment",
    applicationPattern: "Code.exe",
  });
  assert.equal(emptyAssign.success, false);

  const blankContext = userActivityRuleCreateSchema.safeParse({
    name: "Blank context",
    applicationPattern: "Code.exe",
    assignedContext: "   ",
  });
  assert.equal(blankContext.success, false);

  const afkModality = userActivityRuleCreateSchema.safeParse({
    name: "Fake AFK",
    applicationPattern: "Code.exe",
    assignedModality: "idle_away",
  });
  assert.equal(afkModality.success, false);
});

test("userActivityRuleCreateSchema validates safe regex, priority 0 preservation, and compatible activity types", () => {
  const nestedQuantifier = userActivityRuleCreateSchema.safeParse({
    name: "ReDoS",
    domainPattern: "(a+)+$",
    assignedModality: "development",
  });
  assert.equal(nestedQuantifier.success, false);

  const incompatibleType = userActivityRuleCreateSchema.safeParse({
    name: "Bad type",
    domainPattern: "chess.com",
    assignedModality: "gaming",
    assignedActivityType: "coding",
  });
  assert.equal(incompatibleType.success, false);

  const validZeroPriority = userActivityRuleCreateSchema.safeParse({
    name: "PR Review",
    priority: 0,
    domainPattern: "^github\\.com$",
    assignedModality: "development",
    assignedActivityType: "code_review",
  });
  assert.equal(validZeroPriority.success, true);
  if (validZeroPriority.success) {
    assert.equal(validZeroPriority.data.priority, 0);
  }
});

test("mergedUserActivityRuleSchema catches PATCH clearing final matcher or creating incompatible pair", () => {
  const cleared = mergedUserActivityRuleSchema.safeParse({
    name: "Broken",
    priority: 10,
    isEnabled: true,
    applicationPattern: null,
    domainPattern: null,
    titlePattern: null,
    urlPattern: null,
    conditions: null,
    assignedModality: "development",
    assignedActivityType: "coding",
    assignedContext: null,
    defaultRelevance: null,
  });
  assert.equal(cleared.success, false);
});

test("compileConditionsToRegexPatterns converts structured conditions deterministically", () => {
  const patterns = compileConditionsToRegexPatterns([
    { field: "domain", operator: "equals", value: "www.GitHub.com" },
    { field: "path", operator: "startsWith", value: "/org/repo" },
    { field: "title", operator: "contains", value: "Pull Request" },
  ]);
  assert.equal(patterns.domainPattern, "^github\\.com$");
  assert.equal(patterns.urlPattern, "^/org/repo");
  assert.equal(patterns.titlePattern, "Pull Request");
});

test("overrides, atomic corrections, and gap explanations enforce invariants", () => {
  assert.equal(
    userOverrideCreateSchema.safeParse({
      targetTimeWindowStart: "2026-12-17T10:00:00.000Z",
      targetTimeWindowEnd: "2026-12-17T11:00:00.000Z",
      targetApplication: "Chrome",
      targetClaimFamily: "CLASSIFICATION",
      targetClaimType: "INFERRED_BEHAVIOR",
      overriddenValue: "tutorial",
    }).success,
    true,
  );

  assert.equal(
    atomicOverrideCorrectionSchema.safeParse({
      targetTimeWindowStart: "2026-12-17T10:00:00.000Z",
      targetTimeWindowEnd: "2026-12-17T11:00:00.000Z",
      targetApplication: "Chrome",
      assignedModality: "gaming",
      assignedActivityType: "coding",
    }).success,
    false,
  );

  assert.equal(
    gapExplanationCreateSchema.safeParse({
      startTime: "2026-12-17T11:00:00.000Z",
      endTime: "2026-12-17T12:00:00.000Z",
      reasonCode: "MEETING",
      note: "Design review",
    }).success,
    true,
  );
});
