import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient, getExtensionStatus } from "../api/client";
import { getDefaultWebOrigin, validateOriginUrl } from "../lib/env";
import { CheckInView } from "./CheckInView";
import { DiagnosticsView } from "./DiagnosticsView";
import { InactivityView } from "./InactivityView";
import { SettingsView } from "./SettingsView";
import { FocusTab } from "./components/FocusTab";
import { Header } from "./components/Header";
import { MoreTab } from "./components/MoreTab";
import { OutcomeWorkflowSheet } from "./components/OutcomeWorkflowSheet";
import { PlanWorkflowSheet } from "./components/PlanWorkflowSheet";
import { ReviewTab } from "./components/ReviewTab";
import { TodayTab } from "./components/TodayTab";
import { TopNav } from "./components/TopNav";
import {
  type FocusDebriefContext,
  resolveExtensionTodayContext,
  selectDueRecallQueue,
  selectExtensionTodayTasks,
  type Tab,
} from "./lib/today-selector";

type MoreSubView = "menu" | "settings" | "diagnostics";
type ReflectionOverlay = "hourly" | "inactivity" | null;

function resolveTomorrowDateKey(todayDateKey: string): string {
  const [y, m, d] = todayDateKey.split("-").map((part) => Number.parseInt(part, 10));
  if (!y || !m || !d) return todayDateKey;
  const dt = new Date(Date.UTC(y, m - 1, d + 1, 12, 0, 0));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

export function App() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("today");
  const [moreSubView, setMoreSubView] = useState<MoreSubView>("menu");
  const [handoffTaskId, setHandoffTaskId] = useState<string | null | undefined>(undefined);
  const [reflectionOverlay, setReflectionOverlay] = useState<ReflectionOverlay>(null);
  const [reflectContext, setReflectContext] = useState<FocusDebriefContext | null>(null);
  const [showPlanModal, setShowPlanModal] = useState<"tomorrow" | null>(null);
  const [showOutcomeModal, setShowOutcomeModal] = useState(false);

  const isStandalone = useMemo(() => {
    try {
      return (
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("standalone") === "true"
      );
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    if (isStandalone) {
      document.body.classList.add("standalone");
    }
  }, [isStandalone]);

  // Keep popup theme synced cleanly with extension storage
  useEffect(() => {
    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        chrome.storage.local.get(["theme"], (result) => {
          const theme = result?.theme;
          if (theme === "light" || theme === "dark" || theme === "system") {
            document.documentElement.setAttribute("data-theme", theme);
          } else {
            document.documentElement.setAttribute("data-theme", "system");
          }
        });

        const handleThemeChange = (
          changes: { [key: string]: chrome.storage.StorageChange },
          area: string,
        ) => {
          if (area === "local" && changes.theme?.newValue) {
            document.documentElement.setAttribute("data-theme", String(changes.theme.newValue));
          }
        };

        chrome.storage.onChanged?.addListener(handleThemeChange);
        return () => {
          chrome.storage.onChanged?.removeListener(handleThemeChange);
        };
      }
    } catch {
      // Ignored outside extension runtime
    }
  }, []);

  const statusQuery = useQuery({
    queryKey: ["extension-status"],
    queryFn: getExtensionStatus,
    refetchInterval: 10_000,
  });

  const preferencesQuery = useQuery({
    queryKey: ["user-preferences"],
    queryFn: () => apiClient.getUserPreferences(),
    staleTime: 30_000,
  });

  const todayContext = useMemo(
    () => resolveExtensionTodayContext(preferencesQuery.data),
    [preferencesQuery.data],
  );

  const tasksQuery = useQuery({
    queryKey: ["tasks"],
    queryFn: () => apiClient.getTasks(),
  });

  const activeSessionQuery = useQuery({
    queryKey: ["active-session"],
    queryFn: () => apiClient.getActiveSession(),
  });

  const todayPlanQuery = useQuery({
    queryKey: ["today-plan", todayContext.targetDate, todayContext.timezone, todayContext.boundary],
    queryFn: () =>
      apiClient.getTodayPlan(undefined, {
        timezone: todayContext.timezone,
        boundary: todayContext.boundary,
      }),
  });

  const tomorrowPlanQuery = useQuery({
    queryKey: ["tomorrow-plan", todayContext.timezone, todayContext.boundary],
    queryFn: () =>
      apiClient.getTomorrowPlan({
        timezone: todayContext.timezone,
        boundary: todayContext.boundary,
      }),
  });

  const summaryQuery = useQuery({
    queryKey: [
      "today-summary",
      todayContext.interval.start.toISOString(),
      todayContext.interval.end.toISOString(),
      todayContext.timezone,
      todayContext.boundary,
    ],
    queryFn: () =>
      apiClient.getTodaySummary({
        from: todayContext.interval.start.toISOString(),
        to: todayContext.interval.end.toISOString(),
        timezone: todayContext.timezone,
        boundary: todayContext.boundary,
      }),
  });

  const assessmentsQuery = useQuery({
    queryKey: ["assessments"],
    queryFn: () => apiClient.getAssessments(),
  });

  const patternsQuery = useQuery({
    queryKey: ["check-in-patterns"],
    queryFn: () => apiClient.getCheckInPatterns().catch(() => []),
  });

  const invalidateLiveState = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["active-session"] });
    void queryClient.invalidateQueries({ queryKey: ["tasks"] });
    void queryClient.invalidateQueries({ queryKey: ["extension-status"] });
    void queryClient.invalidateQueries({ queryKey: ["assessments"] });
    void queryClient.invalidateQueries({ queryKey: ["today-summary"] });
    void queryClient.invalidateQueries({ queryKey: ["user-preferences"] });
  }, [queryClient]);

  // Listen for notification routing, session sync events, and popup wake/focus events
  useEffect(() => {
    const applyRouting = (
      targetTab?: string,
      targetMode?: string,
      focusContext?: FocusDebriefContext,
    ) => {
      if (targetMode === "inactivity" || targetTab === "inactivity") {
        setReflectionOverlay("inactivity");
      } else if (targetMode === "focus-debrief" && focusContext) {
        setReflectContext(focusContext);
        setReflectionOverlay("hourly");
      } else if (targetMode === "hourly" || targetTab === "reflect" || targetTab === "checkin") {
        setReflectContext(null);
        setReflectionOverlay("hourly");
      } else if (
        targetTab === "today" ||
        targetTab === "focus" ||
        targetTab === "review" ||
        targetTab === "more"
      ) {
        setTab(targetTab);
        setMoreSubView("menu");
        setReflectionOverlay(null);
      }
    };

    try {
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        chrome.storage.local.get(["openToTab", "reflectMode", "reflectFocusContext"], (result) => {
          if (result.openToTab || result.reflectMode) {
            applyRouting(
              result.openToTab as string | undefined,
              result.reflectMode as string | undefined,
              result.reflectFocusContext as FocusDebriefContext | undefined,
            );
            void chrome.storage.local.remove(["openToTab", "reflectMode", "reflectFocusContext"]);
          }
        });
      }
    } catch {
      // Ignore outside extension runtime
    }

    try {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab") || params.get("view");
      const modeParam = params.get("mode");
      if (tabParam || modeParam) {
        applyRouting(tabParam || undefined, modeParam || undefined);
      }
    } catch {
      // Ignore invalid search params
    }

    const handleRuntimeMessage = (msg: {
      type?: string;
      tab?: string;
      mode?: string;
      focusContext?: FocusDebriefContext;
    }) => {
      if (msg?.type === "NAVIGATE_POPUP") {
        applyRouting(msg.tab, msg.mode, msg.focusContext);
      }
      if (msg?.type === "session:updated") {
        invalidateLiveState();
      }
    };

    const handleStorageChange = (changes: { [key: string]: chrome.storage.StorageChange }) => {
      const newTab = changes.openToTab?.newValue as string | undefined;
      const newMode = changes.reflectMode?.newValue as string | undefined;
      if (newTab || newMode) {
        applyRouting(
          newTab,
          newMode,
          changes.reflectFocusContext?.newValue as FocusDebriefContext | undefined,
        );
      }
    };

    const handleWindowFocus = () => {
      if (document.visibilityState === "visible") {
        invalidateLiveState();
      }
    };

    window.addEventListener("focus", handleWindowFocus);
    document.addEventListener("visibilitychange", handleWindowFocus);

    if (typeof chrome !== "undefined") {
      chrome.runtime?.onMessage?.addListener(handleRuntimeMessage);
      chrome.storage?.onChanged?.addListener(handleStorageChange);
    }

    return () => {
      window.removeEventListener("focus", handleWindowFocus);
      document.removeEventListener("visibilitychange", handleWindowFocus);
      if (typeof chrome !== "undefined") {
        chrome.runtime?.onMessage?.removeListener(handleRuntimeMessage);
        chrome.storage?.onChanged?.removeListener(handleStorageChange);
      }
    };
  }, [invalidateLiveState]);

  const activeSession = activeSessionQuery.data ?? null;
  const activeTask = useMemo(() => {
    if (activeSession?.taskId) {
      return tasksQuery.data?.find((t) => t.id === activeSession.taskId) ?? null;
    }
    return tasksQuery.data?.find((t) => t.status === "in_progress") ?? null;
  }, [activeSession?.taskId, tasksQuery.data]);

  const todaySelection = useMemo(
    () =>
      selectExtensionTodayTasks({
        tasks: tasksQuery.data,
        todayPlan: todayPlanQuery.data,
        activeSession,
        context: todayContext,
      }),
    [tasksQuery.data, todayPlanQuery.data, activeSession, todayContext],
  );

  const dueRecall = useMemo(
    () => selectDueRecallQueue(assessmentsQuery.data),
    [assessmentsQuery.data],
  );

  const webUrl = useMemo(
    () => validateOriginUrl(statusQuery.data?.webUrl, getDefaultWebOrigin()),
    [statusQuery.data?.webUrl],
  );

  const notifyCloseModal = () => {
    try {
      if (typeof window !== "undefined") {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: "PRODUCTIVEHIX_CLOSE_MODAL" }, "*");
        }
        window.close();
      }
    } catch {
      // Ignore outside modal iframe
    }
  };

  const handleOpenFocusTab = (taskId: string | null) => {
    setHandoffTaskId(taskId);
    setMoreSubView("menu");
    setTab("focus");
  };

  const handleSelectTab = (nextTab: Tab) => {
    setTab(nextTab);
    setMoreSubView("menu");
  };

  if (reflectionOverlay === "inactivity") {
    return (
      <div className="app-shell">
        <Header
          webUrl={webUrl}
          trackingPaused={Boolean(statusQuery.data?.trackingPaused)}
          isStandalone={isStandalone}
          onClose={() => {
            setReflectionOverlay(null);
            notifyCloseModal();
          }}
        />
        <InactivityView
          isStandalone={isStandalone}
          onComplete={() => {
            setReflectionOverlay(null);
            void queryClient.invalidateQueries({ queryKey: ["extension-status"] });
          }}
          onCancel={() => {
            setReflectionOverlay(null);
          }}
        />
      </div>
    );
  }

  if (reflectionOverlay === "hourly") {
    return (
      <div className="app-shell">
        <Header
          webUrl={webUrl}
          trackingPaused={Boolean(statusQuery.data?.trackingPaused)}
          isStandalone={isStandalone}
          onClose={() => {
            setReflectionOverlay(null);
            setReflectContext(null);
            notifyCloseModal();
          }}
        />
        <CheckInView
          currentTask={activeTask}
          patterns={patternsQuery.data ?? []}
          focusContext={reflectContext}
          isStandalone={isStandalone}
          onComplete={() => {
            setReflectionOverlay(null);
            setReflectContext(null);
            invalidateLiveState();
          }}
          onCancel={() => {
            setReflectionOverlay(null);
            setReflectContext(null);
          }}
          onSwitchToInactivity={() => setReflectionOverlay("inactivity")}
        />
      </div>
    );
  }

  const tomorrowDateKey = resolveTomorrowDateKey(todayContext.targetDate);

  return (
    <div className="app-shell">
      <Header
        webUrl={webUrl}
        trackingPaused={Boolean(statusQuery.data?.trackingPaused)}
        isStandalone={isStandalone}
        onClose={notifyCloseModal}
      />
      <TopNav
        tab={tab}
        onSelectTab={handleSelectTab}
        hasActiveSession={Boolean(activeSession)}
        dueRecallCount={dueRecall.dueCount}
      />

      {tab === "today" ? (
        <TodayTab
          webUrl={webUrl}
          context={todayContext}
          selection={todaySelection}
          tasksQuery={tasksQuery}
          todayPlanQuery={todayPlanQuery}
          summaryQuery={summaryQuery}
          activeSession={activeSession}
          status={statusQuery.data}
          dueRecallCount={dueRecall.dueCount}
          onOpenFocusTab={handleOpenFocusTab}
          onOpenReviewTab={() => handleSelectTab("review")}
          onOpenCheckIn={() => {
            setReflectContext(null);
            setReflectionOverlay("hourly");
          }}
          onOpenTomorrowPlan={() => setShowPlanModal("tomorrow")}
          onOpenOutcomeReview={() => setShowOutcomeModal(true)}
        />
      ) : null}

      {tab === "focus" ? (
        <FocusTab
          webUrl={webUrl}
          status={statusQuery.data}
          tasksQuery={tasksQuery}
          todayOrderedTasks={todaySelection.allEligibleTasks}
          activeSessionQuery={activeSessionQuery}
          handoffTaskId={handoffTaskId}
          onClearHandoff={() => setHandoffTaskId(undefined)}
          onStartReflect={(ctx) => {
            setReflectContext(ctx);
            setReflectionOverlay("hourly");
          }}
          onNavigateToday={() => handleSelectTab("today")}
        />
      ) : null}

      {tab === "review" ? (
        <ReviewTab webUrl={webUrl} assessmentsQuery={assessmentsQuery} />
      ) : null}

      {tab === "more" && moreSubView === "menu" ? (
        <MoreTab
          webUrl={webUrl}
          status={statusQuery.data}
          onOpenSettings={() => setMoreSubView("settings")}
          onOpenDiagnostics={() => setMoreSubView("diagnostics")}
        />
      ) : null}

      {tab === "more" && moreSubView === "settings" ? (
        <SettingsView
          webUrl={webUrl}
          status={statusQuery.data}
          preferences={preferencesQuery.data}
          onBack={() => setMoreSubView("menu")}
          onRefresh={() => {
            void queryClient.invalidateQueries({ queryKey: ["extension-status"] });
          }}
        />
      ) : null}

      {tab === "more" && moreSubView === "diagnostics" ? (
        <DiagnosticsView
          status={statusQuery.data}
          onBack={() => setMoreSubView("menu")}
          onRefresh={() => {
            void queryClient.invalidateQueries({ queryKey: ["extension-status"] });
          }}
        />
      ) : null}

      {showPlanModal === "tomorrow" ? (
        <PlanWorkflowSheet
          title="Plan tomorrow"
          subtitle={`Scheduling goals for ${tomorrowDateKey}`}
          date={tomorrowDateKey}
          initialGoals={
            tomorrowPlanQuery.data?.goals?.map((goal) => ({ id: goal.id, title: goal.title })) ?? []
          }
          onSave={async (goals) => {
            await apiClient.savePlan({ date: tomorrowDateKey, goals });
            await queryClient.invalidateQueries({ queryKey: ["tomorrow-plan"] });
            setShowPlanModal(null);
          }}
          onClose={() => setShowPlanModal(null)}
        />
      ) : null}

      {showOutcomeModal && todayPlanQuery.data?.goals ? (
        <OutcomeWorkflowSheet
          goals={todayPlanQuery.data.goals}
          onSaveOutcome={async (goalId, outcome) => {
            await apiClient.updateGoalOutcome(goalId, outcome);
            await queryClient.invalidateQueries({ queryKey: ["today-plan"] });
          }}
          onClose={() => setShowOutcomeModal(false)}
        />
      ) : null}
    </div>
  );
}
