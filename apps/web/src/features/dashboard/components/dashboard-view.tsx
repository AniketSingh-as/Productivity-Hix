"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CheckSquare, Clock, Monitor } from "lucide-react";
import type { Task } from "@repo/types";
import { PageContainer } from "@shared/components/layout";
import {
  taskQueries,
  useCreateTaskMutation,
  useUpdateTaskMutation,
} from "@features/tasks";
import {
  buildTodayWorklist,
  planQueries,
  selectActionableWorkQueue,
} from "@features/today";
import { useActiveFocusSession } from "@features/sessions";
import { useUserPreferences } from "@features/settings";
import {
  useDashboardActivitySummary,
  useLearningAssessments,
  useRecentActivity,
} from "../api/queries";
import {
  countDueReviewQuestions,
  formatClockHHMM,
  formatProductiveHeadingDate,
  summarizeOpenEstimates,
} from "../lib/home-metrics";
import { useProductiveDayClock } from "../lib/use-productive-day-clock";
import { DashboardLeadZone } from "./dashboard-lead-zone";
import { DashboardAlsoPlannedSection } from "./dashboard-capture-list";
import { DashboardActivityRail } from "./dashboard-activity-rail";

const ONBOARDING_OPTIONS = [
  {
    icon: CheckSquare,
    title: "Plan manually",
    description: "Add tasks and use timers whenever you like.",
    href: "/tasks",
    cta: "Open Tasks",
  },
  {
    icon: Monitor,
    title: "Record computer activity",
    description: "Review collection settings before you connect a device.",
    href: "/devices",
    cta: "View devices",
  },
  {
    icon: Clock,
    title: "Set your day start",
    description: "Keep late-night work together on the same day.",
    href: "/settings",
    cta: "Open Settings",
  },
] as const;

export function DashboardView() {
  const preferencesQuery = useUserPreferences();
  const clock = useProductiveDayClock(preferencesQuery.data);

  const focus = useActiveFocusSession();
  const tasksQuery = useQuery(taskQueries.list());
  const planQuery = useQuery(
    planQueries.today(clock.targetDate, {
      timezone: clock.timezone,
      boundary: clock.boundary,
    }),
  );
  const summaryQuery = useDashboardActivitySummary({
    date: clock.targetDate,
    timezone: clock.timezone,
    boundary: clock.boundary,
    from: clock.fromIso,
    to: clock.toIso,
  });
  const recentQuery = useRecentActivity(3);
  const assessmentsQuery = useLearningAssessments();

  const createTaskMutation = useCreateTaskMutation();
  const updateTaskMutation = useUpdateTaskMutation();
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null);

  const tasks = useMemo(() => tasksQuery.data ?? [], [tasksQuery.data]);
  const tasksResolved = tasksQuery.data !== undefined;
  const planResolved = planQuery.data !== undefined;

  const worklist = useMemo(
    () =>
      buildTodayWorklist({
        targetDate: clock.targetDate,
        dayOptions: clock.dayOptions,
        plan: planQuery.data,
        tasks: tasksQuery.data,
        sessions: undefined,
        activeSession: focus.session,
      }),
    [
      clock.targetDate,
      clock.dayOptions,
      planQuery.data,
      tasksQuery.data,
      focus.session,
    ],
  );

  const queue = useMemo(() => selectActionableWorkQueue(worklist), [worklist]);

  const linkedTask = useMemo(() => {
    const taskId = focus.session?.taskId;
    if (!taskId) return null;
    return tasks.find((t) => t.id === taskId) ?? null;
  }, [focus.session?.taskId, tasks]);

  const openEstimateSummary = useMemo(
    () => summarizeOpenEstimates(queue.ordered.map((item) => item.task)),
    [queue.ordered],
  );

  const dueReviewQuestionCount = useMemo(
    () => countDueReviewQuestions(assessmentsQuery.data, clock.now.getTime()),
    [assessmentsQuery.data, clock.now],
  );

  const hasAnyTaskEver = tasksResolved && tasks.length > 0;
  const hasDevicesOrObservations =
    (recentQuery.data?.items.length ?? 0) > 0 ||
    (recentQuery.data?.desktopDeviceCount ?? 0) > 0 ||
    (recentQuery.data?.browserInstallationCount ?? 0) > 0 ||
    (summaryQuery.data?.activeTime ?? 0) > 0;

  const isFirstUse =
    focus.status === "idle" &&
    tasksResolved &&
    planResolved &&
    !tasksQuery.isError &&
    !planQuery.isError &&
    !hasAnyTaskEver &&
    queue.completedTodayCount === 0 &&
    !hasDevicesOrObservations;

  const isNoPlanReturning =
    focus.status === "idle" &&
    tasksResolved &&
    planResolved &&
    !queue.leading &&
    queue.completedTodayCount === 0 &&
    !isFirstUse;

  // During active session or normal return, show Also planned + Recent activity split;
  // unless we have a confirmed session on top of zero open tasks and still want capture/activity accessible.
  const showStandardSplit = !isFirstUse && !isNoPlanReturning;

  const handleCompleteTask = async (task: Task) => {
    if (updatingTaskId) return;
    setUpdatingTaskId(task.id);
    try {
      await updateTaskMutation.mutateAsync({
        id: task.id,
        input: { status: "done" },
      });
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const handleCreateTask = (input: { title: string; productiveDate: string }) => {
    return createTaskMutation.mutateAsync({
      title: input.title,
      productiveDate: input.productiveDate,
    });
  };

  const fullDateLabel = formatProductiveHeadingDate(clock.targetDate, false);
  const compactDateLabel = formatProductiveHeadingDate(clock.targetDate, true);
  const lastConfirmedTime = recentQuery.data?.lastConfirmedAt
    ? formatClockHHMM(recentQuery.data.lastConfirmedAt, clock.timezone)
    : null;

  return (
    <PageContainer maxWidth="content" className="space-y-0">
      {/* Header: One Home heading, plain productive date, Open Today link */}
      <header className="flex items-baseline justify-between gap-4 pb-4 border-b border-border-subtle">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
          <h1 className="text-[28px] leading-[1.2] font-semibold tracking-tight text-text-primary">
            Home
          </h1>
          <span className="hidden sm:inline text-[14px] text-text-secondary">
            {fullDateLabel}
          </span>
          <span className="sm:hidden text-[13px] text-text-secondary">
            {compactDateLabel}
          </span>
        </div>

        <Link
          href="/today"
          className="hidden sm:inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--accent-default)] hover:underline shrink-0"
        >
          <span>Open Today</span>
          <span aria-hidden="true">→</span>
        </Link>
      </header>

      {/* Zone 1: Authoritative Leading Item */}
      <DashboardLeadZone
        focus={focus}
        linkedTask={linkedTask}
        leadingItem={queue.leading}
        openEstimateSummary={openEstimateSummary}
        completedTodayCount={queue.completedTodayCount}
        targetDate={clock.targetDate}
        tasksResolved={tasksResolved}
        tasksError={tasksQuery.isError}
        planResolved={planResolved}
        planError={planQuery.isError}
        isFirstUse={isFirstUse}
        isCreatingTask={createTaskMutation.isPending}
        onRetryTasks={() => void tasksQuery.refetch()}
        onRetryPlan={() => void planQuery.refetch()}
        onCreateTask={handleCreateTask}
      />

      {/* Zone 2: Horizontal Divider + Mode-Appropriate Split */}
      <div className="border-t border-border-subtle">
        {isFirstUse ? (
          <section aria-labelledby="home-onboarding-heading" className="pt-6 space-y-2">
            <h2
              id="home-onboarding-heading"
              className="text-[18px] font-semibold tracking-tight text-text-primary pb-2"
            >
              Choose how you use ProductiveHix
            </h2>
            <div className="divide-y divide-border-subtle border-t border-border-subtle">
              {ONBOARDING_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                return (
                  <div
                    key={opt.href}
                    className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <Icon
                        className="w-4 h-4 text-text-secondary mt-0.5 shrink-0"
                        aria-hidden="true"
                      />
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-[14px] font-semibold text-text-primary">
                          {opt.title}
                        </div>
                        <p className="text-[13px] text-text-secondary">
                          {opt.description}
                        </p>
                      </div>
                    </div>
                    <Link
                      href={opt.href}
                      className="text-[13px] font-medium text-[var(--accent-default)] hover:underline shrink-0 self-start sm:self-center"
                    >
                      {opt.cta}
                    </Link>
                  </div>
                );
              })}
            </div>
          </section>
        ) : showStandardSplit ? (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.27fr)_minmax(0,1fr)] gap-8 pt-6">
            <DashboardAlsoPlannedSection
              tasks={queue.alsoPlanned}
              targetDate={clock.targetDate}
              isCreating={createTaskMutation.isPending}
              updatingTaskId={updatingTaskId}
              tasksError={tasksQuery.isError}
              onRetryTasks={() => void tasksQuery.refetch()}
              onCompleteTask={handleCompleteTask}
              onCreateTask={handleCreateTask}
            />

            <div className="lg:border-l lg:border-border-subtle lg:pl-8">
              <DashboardActivityRail
                recentData={recentQuery.data}
                recentLoading={recentQuery.isLoading}
                recentError={recentQuery.isError}
                summaryData={summaryQuery.data}
                summaryLoading={summaryQuery.isLoading}
                summaryError={summaryQuery.isError}
                timezone={clock.timezone}
                variant="rail"
                onRetryRecent={() => void recentQuery.refetch()}
                onRetrySummary={() => void summaryQuery.refetch()}
              />
            </div>
          </div>
        ) : (
          <DashboardActivityRail
            recentData={recentQuery.data}
            recentLoading={recentQuery.isLoading}
            recentError={recentQuery.isError}
            summaryData={summaryQuery.data}
            summaryLoading={summaryQuery.isLoading}
            summaryError={summaryQuery.isError}
            timezone={clock.timezone}
            variant="no-plan-split"
            onRetryRecent={() => void recentQuery.refetch()}
            onRetrySummary={() => void summaryQuery.refetch()}
          />
        )}
      </div>

      {/* Footer Strip: Due individual questions + confirmed activity time */}
      {!isFirstUse && (dueReviewQuestionCount > 0 || lastConfirmedTime) && (
        <footer className="mt-8 pt-4 border-t border-border-subtle flex flex-wrap items-center justify-between gap-3 text-[13px] text-text-secondary">
          <div>
            {dueReviewQuestionCount > 0 && (
              <div className="flex items-center gap-3">
                <span>
                  {dueReviewQuestionCount}{" "}
                  {dueReviewQuestionCount === 1 ? "review question" : "review questions"} due
                </span>
                <Link
                  href="/review"
                  className="font-medium text-[var(--accent-default)] hover:underline"
                >
                  Start review
                </Link>
              </div>
            )}
          </div>
          {lastConfirmedTime && (
            <div className="tabular-nums">
              Activity updated at {lastConfirmedTime}
            </div>
          )}
        </footer>
      )}
    </PageContainer>
  );
}
