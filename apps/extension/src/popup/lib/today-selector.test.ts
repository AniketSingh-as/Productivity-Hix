import test from "node:test";
import assert from "node:assert/strict";
import type {
  ActivitySummary,
  DayPlanResponse,
  LearningAssessment,
  Task,
  WorkSession,
} from "@repo/types";
import type { ExtensionStatus } from "../../api/client";
import {
  buildRedactedDiagnosticsText,
  computeSessionElapsedSeconds,
  getObservedSecondsFromSummary,
  resolveExtensionTodayContext,
  resolveSafeWebUrl,
  selectDueRecallQueue,
  selectExtensionTodayTasks,
  validateCustomFocusMinutes,
} from "./today-selector";

function makeTask(partial: Partial<Task> & Pick<Task, "id" | "title">): Task {
  return {
    userId: "u1",
    description: null,
    status: "todo",
    priority: "none",
    plannedDurationMinutes: null,
    plannedStart: null,
    actualDurationSeconds: 0,
    dueAt: null,
    completedAt: null,
    goalId: null,
    productiveDate: "2026-12-18",
    createdAt: "2026-12-18T08:00:00.000Z",
    updatedAt: "2026-12-18T08:00:00.000Z",
    ...partial,
  };
}

test("resolveExtensionTodayContext respects Asia/Calcutta normalization and 04:00 boundary", () => {
  // 2026-12-19 01:30 IST = 2026-12-18T20:00:00Z -> still productive day 2026-12-18 under 04:00 boundary
  const beforeRollover = Date.parse("2026-12-18T20:00:00.000Z");
  const ctxBefore = resolveExtensionTodayContext(
    { timezone: "Asia/Calcutta", dayBoundary: "04:00" },
    beforeRollover,
  );
  assert.equal(ctxBefore.timezone, "Asia/Kolkata");
  assert.equal(ctxBefore.targetDate, "2026-12-18");

  // 2026-12-19 04:15 IST = 2026-12-18T22:45:00Z -> rolled over to 2026-12-19
  const afterRollover = Date.parse("2026-12-18T22:45:00.000Z");
  const ctxAfter = resolveExtensionTodayContext(
    { timezone: "Asia/Kolkata", dayBoundary: "04:00" },
    afterRollover,
  );
  assert.equal(ctxAfter.targetDate, "2026-12-19");
});

test("selectExtensionTodayTasks excludes tomorrow high-priority work and keeps top 1 + 2 layout", () => {
  const ctx = resolveExtensionTodayContext(
    { timezone: "Asia/Kolkata", dayBoundary: "04:00" },
    Date.parse("2026-12-18T10:00:00.000Z"),
  );

  const todayPlan = {
    id: "p1",
    userId: "u1",
    date: "2026-12-18",
    goals: [{ id: "g1", title: "Finish extension", order: 0, outcome: null }],
    createdAt: "2026-12-18T06:00:00.000Z",
    updatedAt: "2026-12-18T06:00:00.000Z",
  } as unknown as DayPlanResponse;

  const tasks: Task[] = [
    makeTask({ id: "t-future", title: "Tomorrow Urgent", priority: "high", productiveDate: "2026-12-19", goalId: "g1" }),
    makeTask({ id: "t-backlog", title: "Backlog Low", priority: "low", productiveDate: null }),
    makeTask({ id: "t-goal", title: "Planned Goal Task", priority: "low", goalId: "g1" }),
    makeTask({ id: "t-high", title: "Today High Task", priority: "high", productiveDate: "2026-12-18" }),
    makeTask({ id: "t-3", title: "Third Today Task", priority: "medium", productiveDate: "2026-12-18" }),
    makeTask({ id: "t-4", title: "Fourth Today Task", priority: "none", productiveDate: "2026-12-18" }),
    makeTask({
      id: "t-done-today",
      title: "Completed Today",
      status: "done",
      completedAt: "2026-12-18T09:00:00.000Z",
    }),
    makeTask({
      id: "t-done-yesterday",
      title: "Completed Yesterday",
      status: "done",
      completedAt: "2026-12-17T09:00:00.000Z",
    }),
  ];

  const selection = selectExtensionTodayTasks({
    tasks,
    todayPlan,
    activeSession: null,
    context: ctx,
  });

  assert.equal(selection.leadTask?.id, "t-goal");
  assert.deepEqual(
    selection.secondaryTasks.map((t) => t.id),
    ["t-high", "t-3"],
  );
  assert.equal(selection.allEligibleTasks.some((t) => t.id === "t-future"), false);
  assert.equal(selection.allEligibleTasks.some((t) => t.id === "t-backlog"), false);
  assert.equal(selection.completedTodayCount, 1);
});

test("getObservedSecondsFromSummary preserves API seconds without dividing by 1000", () => {
  const summary = { activeTime: 2700 } as ActivitySummary;
  assert.equal(getObservedSecondsFromSummary(summary), 2700);
  assert.equal(getObservedSecondsFromSummary(null), 0);
});

test("selectDueRecallQueue counts due questions and picks earliest due unanswered prompt", () => {
  const now = Date.parse("2026-12-18T12:00:00.000Z");
  const assessments: LearningAssessment[] = [
    {
      id: "a2",
      userId: "u1",
      topic: "Later Assessment",
      scheduledAt: "2026-12-18T11:00:00.000Z",
      completedAt: null,
      score: null,
      questions: [
        {
          id: "q3",
          assessmentId: "a2",
          prompt: "Prompt 3",
          answer: null,
          expectedAnswer: "Expected 3",
          score: null,
        },
      ],
    },
    {
      id: "a1",
      userId: "u1",
      topic: "Earliest Assessment",
      scheduledAt: "2026-12-18T09:00:00.000Z",
      completedAt: null,
      score: null,
      questions: [
        {
          id: "q0",
          assessmentId: "a1",
          prompt: "Skipped prompt",
          answer: null,
          expectedAnswer: "Expected 0",
          score: null,
          evaluationMode: "skipped",
          skipped: true,
        },
        {
          id: "q1",
          assessmentId: "a1",
          prompt: "Prompt 1",
          answer: null,
          expectedAnswer: "Expected 1",
          score: null,
        },
      ],
    },
    {
      id: "a-future",
      userId: "u1",
      topic: "Future",
      scheduledAt: "2026-12-18T15:00:00.000Z",
      completedAt: null,
      score: null,
      questions: [
        {
          id: "q9",
          assessmentId: "a-future",
          prompt: "Future prompt",
          answer: null,
          expectedAnswer: "Expected",
          score: null,
        },
      ],
    },
  ];

  const queue = selectDueRecallQueue(assessments, now);
  assert.equal(queue.dueCount, 2);
  assert.equal(queue.dueAssessmentsCount, 2);
  assert.equal(queue.nextItem?.question.id, "q1");
});

test("computeSessionElapsedSeconds reconciles running vs paused server timestamps", () => {
  const running: WorkSession = {
    id: "s1",
    startedAt: "2026-12-18T10:00:00.000Z",
    lastResumedAt: "2026-12-18T10:20:00.000Z",
    endedAt: null,
    durationSeconds: 600,
    isPaused: false,
    source: "manual",
  };
  assert.equal(
    computeSessionElapsedSeconds(running, Date.parse("2026-12-18T10:25:30.000Z")),
    930,
  );

  const paused: WorkSession = {
    ...running,
    isPaused: true,
    pausedAt: "2026-12-18T10:25:00.000Z",
    durationSeconds: 900,
  };
  assert.equal(
    computeSessionElapsedSeconds(paused, Date.parse("2026-12-18T11:00:00.000Z")),
    900,
  );
});

test("validateCustomFocusMinutes and resolveSafeWebUrl enforce safe bounds", () => {
  assert.equal(validateCustomFocusMinutes("25"), 25);
  assert.equal(validateCustomFocusMinutes("720"), 720);
  assert.equal(validateCustomFocusMinutes("0"), null);
  assert.equal(validateCustomFocusMinutes("721"), null);
  assert.equal(validateCustomFocusMinutes("12.5"), null);

  assert.equal(
    resolveSafeWebUrl("https://app.productivehix.test/ignored", "/sessions?sessionId=s1"),
    "https://app.productivehix.test/sessions?sessionId=s1",
  );
  assert.equal(
    resolveSafeWebUrl("javascript:alert(1)", "/settings"),
    "http://localhost:5173/settings",
  );
});

test("buildRedactedDiagnosticsText omits PII, tokens, domains, and installation IDs", () => {
  const status = {
    installationId: "secret-install-id-999",
    authenticated: true,
    webUrl: "https://app.example.com",
    apiUrl: "https://api.example.com",
    deviceToken: "secret-token-xyz",
    trackingPaused: false,
    eventsCreated: 12,
    eventsQueued: 2,
    eventsUploaded: 10,
    lastEvent: {
      domain: "private-bank.com",
      pageTitle: "Secret Account Balance",
      timestamp: "2026-12-18T10:00:00.000Z",
      eventId: "ev1",
    },
    lastUpload: {
      timestamp: "2026-12-18T10:01:00.000Z",
      count: 4,
      status: 200,
    },
    lastAttempt: {
      timestamp: "2026-12-18T10:02:00.000Z",
      status: 503,
      error: "UPSTREAM_503",
    },
    lastError: {
      timestamp: "2026-12-18T10:02:00.000Z",
      code: "UPSTREAM_503",
      message: "Authorization Bearer secret-token-xyz",
    },
    apiReachable: true,
    desktop: {
      connected: true,
      paired: true,
      activityWatchRunning: true,
    },
    currentActivity: {
      domain: "private-bank.com",
      pageTitle: "Secret Account Balance",
      durationMs: 5000,
    },
  } as ExtensionStatus;

  const summary = buildRedactedDiagnosticsText(status);
  assert.equal(summary.includes("secret-install-id-999"), false);
  assert.equal(summary.includes("secret-token-xyz"), false);
  assert.equal(summary.includes("private-bank.com"), false);
  assert.equal(summary.includes("Secret Account Balance"), false);
  assert.equal(summary.includes("UPSTREAM_503"), true);
  assert.equal(summary.includes("Queued records: 2"), true);
});
