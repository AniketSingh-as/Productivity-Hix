import {
  DEFAULT_PRODUCTIVE_DAY_BOUNDARY,
  resolveEffectiveTimezone,
  resolveProductiveDay,
  type DailyGoal,
  type DayPlanResponse,
  type ProductiveDayOptions,
  type Task,
  type UserPreferences,
  type WorkSession,
} from "@repo/types";
import {
  dueDateKey,
  isCompletedTodayTask,
  isOverdueTask,
  isTodayTask,
} from "@features/tasks/lib/task-scopes";

export type GoalColorRole = "violet" | "blue" | "teal" | "other";

export interface TodayGoalGroup {
  goal: DailyGoal;
  colorRole: GoalColorRole;
  tasks: Task[];
  openEstimatedMinutes: number;
  openCount: number;
  estimatedOpenCount: number;
}

export interface TodayContinuingGoalGroup {
  goalId: string;
  goalTitle: string;
  colorRole: GoalColorRole;
  tasks: Task[];
  openEstimatedMinutes: number;
  openCount: number;
  estimatedOpenCount: number;
}

export type ContextOnlyReason = "due-today" | "in-focus";

export interface TodayContextOnlyItem {
  task: Task;
  reason: ContextOnlyReason;
}

export interface TodayCarryoverItem {
  task: Task;
  /** "deadline" when dueAt passed; "scheduled" when only productiveDate passed. */
  reason: "deadline" | "scheduled";
  dateKey: string;
}

export interface TodayWorkloadSummary {
  /** Sum of `plannedDurationMinutes` across eligible open planned tasks (excludes due-only / cancelled / done). */
  openEstimatedMinutes: number;
  openPlannedCount: number;
  estimatedOpenCount: number;
  unestimatedOpenCount: number;
  /**
   * Full active duration (minutes, floored) of finished sessions whose
   * `startedAt` falls on `targetDate` in the configured timezone/boundary.
   * Null when sessions are unresolved or capped without guaranteed coverage.
   */
  finishedFocusMinutes: number | null;
  finishedSessionsCount: number;
  /** True when the sessions list hits the default API page cap (50), indicating partial coverage is possible. */
  sessionsCoverageUncertain: boolean;
}

export interface SuggestedNextTask {
  task: Task;
  reason: string;
}

export interface ActionableQueueItem {
  task: Task;
  reason: string;
  groupLabel: string | null;
}

export interface ActionableWorkQueue {
  ordered: ActionableQueueItem[];
  leading: ActionableQueueItem | null;
  alsoPlanned: Task[];
  completedTodayCount: number;
}

export interface TodayWorklist {
  targetDate: string;
  dayOptions: Required<ProductiveDayOptions>;
  isPlanMatchedToDate: boolean;
  goalGroups: TodayGoalGroup[];
  continuingGoalGroups: TodayContinuingGoalGroup[];
  otherTasks: Task[];
  otherEstimatedMinutes: number;
  contextOnlyItems: TodayContextOnlyItem[];
  completedTasks: Task[];
  /** Tasks actually completed inside today's [start, end) productive interval (never null completedAt). */
  todayCompletedTasks: Task[];
  overdueCarryover: TodayCarryoverItem[];
  openOrderedTasks: Task[];
  goalColorMap: Record<string, GoalColorRole>;
  workload: TodayWorkloadSummary;
  suggestedNext: SuggestedNextTask | null;
  isGenuinelyEmpty: boolean;
}

const GOAL_PALETTE: readonly GoalColorRole[] = ["violet", "blue", "teal"];

const PRIORITY_WEIGHT: Record<Task["priority"], number> = {
  high: 3,
  medium: 2,
  low: 1,
  none: 0,
};

/**
 * Resolves the authoritative productive day context from user preferences
 * (`timezone` + `dayBoundary`), falling back to the runtime timezone and midnight.
 */
export function resolveTodayContext(
  preferences?: Pick<UserPreferences, "timezone" | "dayBoundary"> | null,
  now: Date = new Date(),
): {
  targetDate: string;
  timezone: string;
  boundary: string;
  dayOptions: Required<ProductiveDayOptions>;
} {
  const timezone = resolveEffectiveTimezone(preferences?.timezone);
  const boundary = preferences?.dayBoundary?.trim() || DEFAULT_PRODUCTIVE_DAY_BOUNDARY;
  const dayOptions: Required<ProductiveDayOptions> = { timezone, boundary };
  const targetDate = resolveProductiveDay(now, dayOptions);
  return { targetDate, timezone, boundary, dayOptions };
}

export function formatMinutesCompact(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatFullDayHeading(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map((num) => parseInt(num, 10));
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return dt.toLocaleDateString("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
}

export function formatShortMonthDay(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map((num) => parseInt(num, 10));
  if (!y || !m || !d) return dateKey;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function compareTasksStable(a: Task, b: Task): number {
  const pDiff =
    (PRIORITY_WEIGHT[b.priority || "none"] || 0) -
    (PRIORITY_WEIGHT[a.priority || "none"] || 0);
  if (pDiff !== 0) return pDiff;
  const ca = Date.parse(a.createdAt || "") || 0;
  const cb = Date.parse(b.createdAt || "") || 0;
  if (ca !== cb) return ca - cb;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function sumOpenEstimates(tasks: Task[]): { minutes: number; estimatedCount: number } {
  let minutes = 0;
  let estimatedCount = 0;
  for (const t of tasks) {
    if (t.status === "done" || t.status === "cancelled") continue;
    if (t.plannedDurationMinutes != null && t.plannedDurationMinutes > 0) {
      minutes += t.plannedDurationMinutes;
      estimatedCount += 1;
    }
  }
  return { minutes, estimatedCount };
}

/**
 * Reconciles the chosen day's plan (`goals` + nested tasks), the canonical `tasks`
 * query, any active `WorkSession`, and all sessions into a single deduplicated,
 * deterministic worklist keyed by stable task ID.
 *
 * Truthfulness rules:
 * - A stale `plan` whose `plan.date !== targetDate` is ignored cleanly.
 * - Canonical fields from `tasks` always supersede nested snapshots on `plan.goals`,
 *   while nested plan tasks still hydrate when `tasks` is partially loaded/unresolved.
 * - Cancelled tasks and tasks explicitly moved to future days never resurrect from
 *   nested plan records.
 * - Every task ID renders at most once across open plan sections, context-only items,
 *   and collapsed completed items.
 */
export function buildTodayWorklist(params: {
  targetDate: string;
  dayOptions: Required<ProductiveDayOptions>;
  plan: DayPlanResponse | null | undefined;
  tasks: Task[] | null | undefined;
  sessions: WorkSession[] | null | undefined;
  activeSession: WorkSession | null | undefined;
}): TodayWorklist {
  const { targetDate, dayOptions, plan, tasks, sessions, activeSession } = params;

  const isPlanMatchedToDate = Boolean(plan && plan.date === targetDate);
  const planGoals = isPlanMatchedToDate
    ? [...(plan?.goals ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    : [];
  const planGoalIds = new Set(planGoals.map((g) => g.id));
  const goalTitleById = new Map(planGoals.map((g) => [g.id, g.title]));

  // Map canonical tasks by ID first, then hydrate missing entries from matched plan.
  const mergedById = new Map<string, Task>();
  if (tasks) {
    for (const t of tasks) {
      const resolvedTitle =
        t.goalTitle ?? (t.goalId ? goalTitleById.get(t.goalId) ?? null : null);
      mergedById.set(t.id, resolvedTitle !== t.goalTitle ? { ...t, goalTitle: resolvedTitle } : t);
    }
  } else if (isPlanMatchedToDate && plan) {
    for (const g of planGoals) {
      for (const nested of g.tasks ?? []) {
        if (!mergedById.has(nested.id)) {
          mergedById.set(nested.id, {
            ...nested,
            goalId: nested.goalId ?? g.id,
            goalTitle: nested.goalTitle ?? g.title,
          });
        }
      }
    }
    for (const ind of plan.independentTasks ?? []) {
      if (!mergedById.has(ind.id)) {
        mergedById.set(ind.id, ind);
      }
    }
  }

  // Reconcile active session ownership directly onto the task map without mutating inputs.
  const liveTaskId =
    activeSession && !activeSession.endedAt ? activeSession.taskId ?? null : null;

  const allReconciledTasks = Array.from(mergedById.values()).map((t) => {
    const isLive = liveTaskId != null ? t.id === liveTaskId : Boolean(t.hasActiveSession);
    return isLive !== Boolean(t.hasActiveSession) ? { ...t, hasActiveSession: isLive } : t;
  });

  // Deterministic goal color assignment
  const goalColorMap: Record<string, GoalColorRole> = {};
  planGoals.forEach((g, idx) => {
    goalColorMap[g.id] = GOAL_PALETTE[idx % GOAL_PALETTE.length];
  });

  const todayTasks: Task[] = [];
  const overdueCarryover: TodayCarryoverItem[] = [];

  for (const t of allReconciledTasks) {
    if (t.status === "cancelled") continue;

    if (isTodayTask(t, targetDate, planGoalIds, dayOptions)) {
      todayTasks.push(t);
    } else if (isOverdueTask(t, targetDate, planGoalIds, dayOptions)) {
      const due = dueDateKey(t.dueAt, dayOptions);
      if (due !== null && due < targetDate) {
        overdueCarryover.push({ task: t, reason: "deadline", dateKey: due });
      } else {
        overdueCarryover.push({
          task: t,
          reason: "scheduled",
          dateKey: t.productiveDate ?? targetDate,
        });
      }
    }
  }

  overdueCarryover.sort((a, b) => {
    if (a.dateKey !== b.dateKey) return a.dateKey < b.dateKey ? -1 : 1;
    return compareTasksStable(a.task, b.task);
  });

  const completedTasks: Task[] = [];
  const byPlanGoal = new Map<string, Task[]>();
  for (const g of planGoals) byPlanGoal.set(g.id, []);

  const byContinuingGoal = new Map<string, { goalTitle: string; tasks: Task[] }>();
  const otherTasks: Task[] = [];
  const contextOnlyItems: TodayContextOnlyItem[] = [];
  const seenOpenIds = new Set<string>();

  for (const t of todayTasks) {
    if (t.status === "done") {
      completedTasks.push(t);
      continue;
    }
    if (seenOpenIds.has(t.id)) continue;
    seenOpenIds.add(t.id);

    if (t.goalId && planGoalIds.has(t.goalId)) {
      byPlanGoal.get(t.goalId)!.push(t);
      continue;
    }

    if (t.goalId) {
      const group = byContinuingGoal.get(t.goalId);
      if (group) {
        group.tasks.push(t);
      } else {
        byContinuingGoal.set(t.goalId, {
          goalTitle: t.goalTitle || "Continuing goal",
          tasks: [t],
        });
      }
      continue;
    }

    const due = dueDateKey(t.dueAt, dayOptions);
    const isScheduledToday = t.productiveDate === targetDate;
    const isDueToday = due === targetDate;
    const isActiveFromElsewhere = Boolean(t.hasActiveSession) && !isScheduledToday;

    if (isActiveFromElsewhere) {
      contextOnlyItems.push({ task: t, reason: "in-focus" });
    } else if (isDueToday && !isScheduledToday) {
      contextOnlyItems.push({ task: t, reason: "due-today" });
    } else {
      otherTasks.push(t);
    }
  }

  completedTasks.sort(compareTasksStable);
  otherTasks.sort(compareTasksStable);
  contextOnlyItems.sort((a, b) => compareTasksStable(a.task, b.task));

  const goalGroups: TodayGoalGroup[] = planGoals.map((goal) => {
    const groupTasks = [...(byPlanGoal.get(goal.id) ?? [])].sort(compareTasksStable);
    const est = sumOpenEstimates(groupTasks);
    return {
      goal,
      colorRole: goalColorMap[goal.id] ?? "violet",
      tasks: groupTasks,
      openEstimatedMinutes: est.minutes,
      openCount: groupTasks.length,
      estimatedOpenCount: est.estimatedCount,
    };
  });

  const continuingEntries = Array.from(byContinuingGoal.entries()).sort((a, b) =>
    a[1].goalTitle.localeCompare(b[1].goalTitle)
  );
  const continuingGoalGroups: TodayContinuingGoalGroup[] = continuingEntries.map(
    ([goalId, entry], idx) => {
      const sorted = [...entry.tasks].sort(compareTasksStable);
      const est = sumOpenEstimates(sorted);
      const colorRole = GOAL_PALETTE[(planGoals.length + idx) % GOAL_PALETTE.length];
      goalColorMap[goalId] = colorRole;
      return {
        goalId,
        goalTitle: entry.goalTitle,
        colorRole,
        tasks: sorted,
        openEstimatedMinutes: est.minutes,
        openCount: sorted.length,
        estimatedOpenCount: est.estimatedCount,
      };
    }
  );

  const otherEstimates = sumOpenEstimates(otherTasks);

  // Eligible planned open tasks = goal commitments + continuing goals + scheduled other tasks
  // Excludes due-only / active-elsewhere unscheduled items, completed, cancelled, and carryover.
  const plannedOpenTasks = [
    ...goalGroups.flatMap((g) => g.tasks),
    ...continuingGoalGroups.flatMap((g) => g.tasks),
    ...otherTasks,
  ];
  const plannedOpenSum = sumOpenEstimates(plannedOpenTasks);

  // Finished focus sessions started on targetDate (inclusive of independent sessions; never live)
  let finishedFocusMinutes: number | null = null;
  let finishedSessionsCount = 0;
  let sessionsCoverageUncertain = false;

  if (sessions !== null && sessions !== undefined) {
    sessionsCoverageUncertain = sessions.length >= 50;
    let totalSeconds = 0;
    for (const s of sessions) {
      if (!s.endedAt || !s.startedAt) continue;
      if (resolveProductiveDay(s.startedAt, dayOptions) !== targetDate) continue;
      totalSeconds += Math.max(0, s.durationSeconds ?? 0);
      finishedSessionsCount += 1;
    }
    finishedFocusMinutes = Math.floor(totalSeconds / 60);
  }

  const workload: TodayWorkloadSummary = {
    openEstimatedMinutes: plannedOpenSum.minutes,
    openPlannedCount: plannedOpenTasks.length,
    estimatedOpenCount: plannedOpenSum.estimatedCount,
    unestimatedOpenCount: plannedOpenTasks.length - plannedOpenSum.estimatedCount,
    finishedFocusMinutes,
    finishedSessionsCount,
    sessionsCoverageUncertain,
  };

  // Ordered open tasks across all displayed open sections (for Schedule list + Suggested next)
  const openOrderedTasks = [
    ...plannedOpenTasks,
    ...contextOnlyItems.map((i) => i.task),
  ];

  let suggestedNext: SuggestedNextTask | null = null;
  if (openOrderedTasks.length > 0) {
    // Deterministic pick: highest priority across plan order, stable tie-breaker by plan position
    let best = openOrderedTasks[0];
    let bestWeight = PRIORITY_WEIGHT[best.priority || "none"] || 0;
    for (let i = 1; i < openOrderedTasks.length; i += 1) {
      const candidate = openOrderedTasks[i];
      const w = PRIORITY_WEIGHT[candidate.priority || "none"] || 0;
      if (w > bestWeight) {
        best = candidate;
        bestWeight = w;
      }
    }
    const reasonParts: string[] = [];
    if (best.priority && best.priority !== "none") {
      reasonParts.push(
        `${best.priority.charAt(0).toUpperCase()}${best.priority.slice(1)} priority`
      );
    } else if (best.goalId && planGoalIds.has(best.goalId)) {
      reasonParts.push("Current goal");
    } else {
      reasonParts.push("Planned for today");
    }
    if (best.plannedDurationMinutes && best.plannedDurationMinutes > 0) {
      reasonParts.push(`${formatMinutesCompact(best.plannedDurationMinutes)} estimate`);
    }
    suggestedNext = {
      task: best,
      reason: reasonParts.join(" · "),
    };
  }

  const hasAnyActiveSession = Boolean(activeSession && !activeSession.endedAt);
  const isGenuinelyEmpty =
    Boolean(plan !== undefined && tasks !== undefined) &&
    planGoals.length === 0 &&
    openOrderedTasks.length === 0 &&
    completedTasks.length === 0 &&
    overdueCarryover.length === 0 &&
    !hasAnyActiveSession;

  const todayCompletedTasks = allReconciledTasks
    .filter((t) => isCompletedTodayTask(t, targetDate, dayOptions))
    .sort((a, b) => Date.parse(b.completedAt ?? "") - Date.parse(a.completedAt ?? ""));

  return {
    targetDate,
    dayOptions,
    isPlanMatchedToDate,
    goalGroups,
    continuingGoalGroups,
    otherTasks,
    otherEstimatedMinutes: otherEstimates.minutes,
    contextOnlyItems,
    completedTasks,
    todayCompletedTasks,
    overdueCarryover,
    openOrderedTasks,
    goalColorMap,
    workload,
    suggestedNext,
    isGenuinelyEmpty,
  };
}

function buildLeadReason(task: Task, hasExplicitGoalPlan: boolean): string {
  const parts: string[] = [];
  if (task.goalTitle?.trim()) parts.push(task.goalTitle.trim());
  if (task.status === "in_progress") {
    parts.push("In progress");
  } else if (hasExplicitGoalPlan) {
    parts.push("In today's plan");
  } else if (task.priority && task.priority !== "none") {
    parts.push(`${task.priority.charAt(0).toUpperCase()}${task.priority.slice(1)} priority`);
  } else {
    parts.push("Planned for today");
  }
  if (task.plannedDurationMinutes && task.plannedDurationMinutes > 0) {
    parts.push(`${task.plannedDurationMinutes} min estimate`);
  }
  return parts.join(" · ");
}

/**
 * Canonical Home / Today / Extension actionable task selector.
 *
 * Ordering guarantees (shared across Home, Today, and Browser Extension):
 * 1. `in_progress` status first
 * 2. Explicit plan placement (`plannedStart` / Goal order in today's plan) within same status
 * 3. Task urgency (`high` > `medium` > `low` > `none`)
 * 4. Nearest due timestamp (`dueAt`, null sinks after dated)
 * 5. Creation timestamp (oldest first)
 * 6. Stable task ID tie-breaker
 *
 * Excludes tomorrow-only, future-scheduled, done, and cancelled work.
 */
export function selectActionableWorkQueue(worklist: TodayWorklist): ActionableWorkQueue {
  const explicitPlanIndex = new Map<string, number>();
  let planIdx = 0;
  for (const g of worklist.goalGroups) {
    for (const t of g.tasks) {
      explicitPlanIndex.set(t.id, planIdx++);
    }
  }
  for (const g of worklist.continuingGoalGroups) {
    for (const t of g.tasks) {
      explicitPlanIndex.set(t.id, planIdx++);
    }
  }
  for (const t of worklist.otherTasks) {
    explicitPlanIndex.set(t.id, planIdx++);
  }

  const todayPlanGoalIds = new Set(worklist.goalGroups.map((g) => g.goal.id));

  const sorted = [...worklist.openOrderedTasks].sort((a, b) => {
    const aInProgress = a.status === "in_progress" ? 1 : 0;
    const bInProgress = b.status === "in_progress" ? 1 : 0;
    if (aInProgress !== bInProgress) return bInProgress - aInProgress;

    const aPlanOrder = a.goalId && todayPlanGoalIds.has(a.goalId)
      ? (explicitPlanIndex.get(a.id) ?? Number.MAX_SAFE_INTEGER)
      : Number.MAX_SAFE_INTEGER;
    const bPlanOrder = b.goalId && todayPlanGoalIds.has(b.goalId)
      ? (explicitPlanIndex.get(b.id) ?? Number.MAX_SAFE_INTEGER)
      : Number.MAX_SAFE_INTEGER;
    if (aPlanOrder !== bPlanOrder) return aPlanOrder - bPlanOrder;

    const pDiff =
      (PRIORITY_WEIGHT[b.priority || "none"] || 0) -
      (PRIORITY_WEIGHT[a.priority || "none"] || 0);
    if (pDiff !== 0) return pDiff;

    const aDue = a.dueAt ? Date.parse(a.dueAt) : Number.POSITIVE_INFINITY;
    const bDue = b.dueAt ? Date.parse(b.dueAt) : Number.POSITIVE_INFINITY;
    const aDueSafe = Number.isNaN(aDue) ? Number.POSITIVE_INFINITY : aDue;
    const bDueSafe = Number.isNaN(bDue) ? Number.POSITIVE_INFINITY : bDue;
    if (aDueSafe !== bDueSafe) return aDueSafe - bDueSafe;

    const ca = Date.parse(a.createdAt || "") || 0;
    const cb = Date.parse(b.createdAt || "") || 0;
    if (ca !== cb) return ca - cb;

    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });

  const ordered: ActionableQueueItem[] = sorted.map((task) => {
    const inExplicitGoal = Boolean(task.goalId && todayPlanGoalIds.has(task.goalId));
    return {
      task,
      reason: buildLeadReason(task, inExplicitGoal),
      groupLabel: task.goalTitle ?? null,
    };
  });

  return {
    ordered,
    leading: ordered[0] ?? null,
    alsoPlanned: ordered.slice(1).map((item) => item.task),
    completedTodayCount: worklist.todayCompletedTasks.length,
  };
}
