"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { TimelineBlock, TimelineGapItem } from "@repo/types";
import type { RuleConditionInput } from "@repo/validation";
import { useTasksList } from "@features/tasks/api/queries";
import { useActivityOverrides } from "@features/settings/api/queries";
import { useDeleteActivityOverride } from "@features/settings/api/mutations";
import { ArrowLeft, ChevronRight, X } from "lucide-react";
import {
  useAtomicOverrideCorrection,
  useExplainTimelineGap,
  useLinkBlockToTask,
  useUnlinkBlockFromTask,
} from "../api/queries";
import {
  ACTIVITY_TYPE_LABELS,
  PERMITTED_TYPES_BY_FAMILY,
  USER_ASSIGNABLE_MODALITIES,
  formatChannelLabel,
  formatClockTime,
  formatCompactDuration,
  formatElapsedPrecision,
  formatFriendlyAppName,
  formatProvenanceLabel,
  getBlockVisualMeta,
  getModalityMeta,
} from "./timeline-theme";
import { TimelineCategoryIcon } from "./timeline-category-icon";

export interface RuleDraftFromBlock {
  name: string;
  conditions: RuleConditionInput[];
  assignedModality?: string | null;
  assignedActivityType?: string | null;
  assignedContext?: string | null;
}

export type DrawerSelection =
  | { kind: "block"; block: TimelineBlock; initialMode?: "details" | "correction" }
  | { kind: "gap"; gap: TimelineGapItem };

interface TimelineDrawerProps {
  selection: DrawerSelection | null;
  timezone: string;
  returnFocusTo?: HTMLElement | null;
  onClose: () => void;
  onCreateRuleFromBlock: (draft: RuleDraftFromBlock) => void;
}

const GAP_REASON_OPTIONS = [
  { code: "AFK", label: "Away from desk" },
  { code: "OFFLINE_WORK", label: "Offline work" },
  { code: "MEETING", label: "Offline meeting or call" },
  { code: "BREAK", label: "Rest or break" },
  { code: "SLEEP", label: "Rest or sleep" },
  { code: "COMMUTE", label: "Travel or commute" },
  { code: "DEVICE_OFF", label: "Device powered off or sleeping" },
  { code: "PRIVACY_PAUSED", label: "Tracking paused" },
  { code: "OTHER", label: "Other" },
] as const;

type GapReasonCode = (typeof GAP_REASON_OPTIONS)[number]["code"];

export function TimelineDrawer({
  selection,
  timezone,
  returnFocusTo,
  onClose,
  onCreateRuleFromBlock,
}: TimelineDrawerProps) {
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  const [mode, setMode] = useState<"details" | "correction" | "gap">("details");
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [taskPickerOpen, setTaskPickerOpen] = useState(false);
  const [techOpen, setTechOpen] = useState(false);

  const [taskSearch, setTaskSearch] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  // Correction form state
  const [corrModality, setCorrModality] = useState<string>("development");
  const [corrType, setCorrType] = useState<string>("");
  const [corrContext, setCorrContext] = useState<string>("");
  const [corrReason, setCorrReason] = useState<string>("");

  // Gap form state
  const [gapReasonCode, setGapReasonCode] = useState<GapReasonCode>("AFK");
  const [gapNote, setGapNote] = useState<string>("");

  const tasksQuery = useTasksList();
  const overridesQuery = useActivityOverrides();
  const deleteOverride = useDeleteActivityOverride();
  const atomicCorrection = useAtomicOverrideCorrection();
  const linkTask = useLinkBlockToTask();
  const unlinkTask = useUnlinkBlockFromTask();
  const explainGap = useExplainTimelineGap();

  useEffect(() => {
    setActionError(null);
    setCopiedUrl(false);
    setTaskSearch("");
    setTaskPickerOpen(false);
    setTechOpen(false);
    if (!selection) return;

    if (selection.kind === "gap") {
      setMode("gap");
      const existingCode = selection.gap.explanation?.reasonCode as GapReasonCode | undefined;
      setGapReasonCode(
        existingCode && GAP_REASON_OPTIONS.some((o) => o.code === existingCode)
          ? existingCode
          : "AFK",
      );
      setGapNote(selection.gap.explanation?.note ?? "");
    } else {
      const blk = selection.block;
      setMode(selection.initialMode ?? "details");
      const mod = blk.modality.primary?.value ?? "unknown";
      setCorrModality(mod === "idle_away" ? "unknown" : mod);
      const actType = blk.activityType ?? "";
      setCorrType(actType === "idle_away" ? "" : actType);
      setCorrContext(blk.modality.context?.value ?? "");
      setCorrReason("");
    }
  }, [selection]);

  useEffect(() => {
    if (!selection) return;
    closeButtonRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        returnFocusTo?.focus?.();
        return;
      }

      if (e.key === "Tab" && drawerRef.current) {
        const focusables = drawerRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selection, onClose, returnFocusTo]);

  const handleCloseClick = () => {
    onClose();
    returnFocusTo?.focus?.();
  };

  const filteredTasks = useMemo(() => {
    const allTasks = tasksQuery.data ?? [];
    const q = taskSearch.trim().toLowerCase();
    return allTasks.filter((t) => !q || t.title.toLowerCase().includes(q)).slice(0, 8);
  }, [tasksQuery.data, taskSearch]);

  const overlappingOverrides = useMemo(() => {
    if (!selection || selection.kind !== "block") return [];
    const blkStart = Date.parse(selection.block.startTime);
    const blkEnd = Date.parse(selection.block.endTime);
    return (overridesQuery.data?.overrides ?? []).filter((ov) => {
      if (ov.associatedTaskId) return false;
      const ovStart = Date.parse(ov.targetTimeWindowStart);
      const ovEnd = Date.parse(ov.targetTimeWindowEnd);
      return ovStart < blkEnd && ovEnd > blkStart;
    });
  }, [selection, overridesQuery.data]);

  if (!selection) return null;

  const isGap = selection.kind === "gap";
  const block = selection.kind === "block" ? selection.block : null;
  const gap = selection.kind === "gap" ? selection.gap : null;

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!block) return;
    setActionError(null);
    try {
      await atomicCorrection.mutateAsync({
        targetTimeWindowStart: block.startTime,
        targetTimeWindowEnd: block.endTime,
        targetApplication: block.primaryApplication,
        assignedModality: corrModality as never,
        assignedActivityType: corrType ? (corrType as never) : null,
        assignedContext: corrContext.trim() ? corrContext.trim() : null,
        reason: corrReason.trim() || undefined,
      });
      setMode("details");
      onClose();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to save correction");
    }
  };

  const handleLinkTask = async (taskId: string) => {
    if (!block) return;
    setActionError(null);
    try {
      await linkTask.mutateAsync({
        targetTimeWindowStart: block.startTime,
        targetTimeWindowEnd: block.endTime,
        targetApplication: block.primaryApplication,
        taskId,
      });
      setTaskSearch("");
      setTaskPickerOpen(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to link task");
    }
  };

  const handleUnlinkTask = async () => {
    if (!block?.intentLink?.taskId) return;
    setActionError(null);
    try {
      await unlinkTask.mutateAsync({
        targetTimeWindowStart: block.startTime,
        targetTimeWindowEnd: block.endTime,
        taskId: block.intentLink.taskId,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to unlink task");
    }
  };

  const handleSaveGapExplanation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gap) return;
    setActionError(null);
    try {
      await explainGap.mutateAsync({
        gapId: gap.id.startsWith("gap-") ? undefined : gap.id,
        startTime: gap.startTime,
        endTime: gap.endTime,
        reasonCode: gapReasonCode,
        note: gapNote.trim() || null,
      });
      onClose();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to save note");
    }
  };

  const permittedCorrTypes = PERMITTED_TYPES_BY_FAMILY[corrModality] ?? [];

  const triggerNewRuleFromBlock = () => {
    if (!block) return;
    const conditions: RuleConditionInput[] = [];
    if (block.domain) {
      conditions.push({ field: "domain", operator: "equals", value: block.domain });
    } else if (block.primaryApplication) {
      conditions.push({
        field: "application",
        operator: "equals",
        value: block.primaryApplication,
      });
    }
    const mod = block.modality.primary?.value ?? "unknown";
    onCreateRuleFromBlock({
      name: block.domain ? `Classify ${block.domain}` : `Classify ${formatFriendlyAppName(block.primaryApplication)}`,
      conditions,
      assignedModality: mod === "idle_away" ? "unknown" : mod,
      assignedActivityType: block.activityType ?? null,
      assignedContext: block.modality.context?.value ?? null,
    });
  };

  const getBlockHeadline = (blk: TimelineBlock) => {
    if (blk.isAfkBlock) return "Away from computer";
    const mod = blk.modality.primary?.value ?? "unknown";
    const meta = getModalityMeta(mod);
    const typeLabel =
      blk.activityType && blk.activityType !== "unknown"
        ? ACTIVITY_TYPE_LABELS[blk.activityType] ?? blk.activityType
        : meta.shortLabel;
    if (blk.modality.context?.value) {
      return `${typeLabel} · ${blk.modality.context.value}`;
    }
    return blk.cleanTitle || `${typeLabel}`;
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/45 backdrop-blur-[1px]"
      onClick={handleCloseClick}
    >
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label={
          isGap
            ? "Recording gap"
            : mode === "correction"
              ? "Correct this interval"
              : "Activity details"
        }
        onClick={(e) => e.stopPropagation()}
        className="relative flex flex-col h-full w-full sm:w-[496px] max-w-[524px] bg-[var(--tasks-card)] border-l border-[var(--tasks-divider)] shadow-2xl text-[var(--tasks-text-primary)]"
      >
        {/* Drawer Header */}
        <header className="flex items-center justify-between gap-3 px-6 pt-5 pb-3">
          <div className="flex items-center gap-2 min-w-0">
            {block && mode === "correction" && (
              <button
                type="button"
                aria-label="Back to details"
                onClick={() => setMode("details")}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--tasks-text-secondary)] hover:text-[var(--tasks-text-primary)] hover:bg-[var(--tasks-canvas)]"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <span className="text-xs font-medium text-[var(--tasks-text-secondary)]">
              {isGap
                ? "Recording gap"
                : mode === "correction"
                  ? "Correct this interval"
                  : "Activity details"}
            </span>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label="Close drawer"
            onClick={handleCloseClick}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--tasks-text-secondary)] hover:text-[var(--tasks-text-primary)] hover:bg-[var(--tasks-canvas)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tasks-accent)]"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 pb-6 space-y-6">
          {actionError && (
            <div
              role="alert"
              className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400"
            >
              {actionError}
            </div>
          )}

          {/* 1. RECORDING GAP DRAWER (Matches Gap-dark/light.png) */}
          {gap && (
            <form id="gap-explain-form" onSubmit={handleSaveGapExplanation} className="space-y-6">
              <div className="space-y-1.5">
                <h2 className="text-xl font-semibold tracking-tight text-[var(--tasks-text-primary)]">
                  No activity recorded
                </h2>
                <p className="text-xs font-mono tabular-nums text-[var(--tasks-text-secondary)]">
                  {formatClockTime(gap.startTime, timezone)}–{formatClockTime(gap.endTime, timezone)} ·{" "}
                  {formatCompactDuration(gap.durationMs)}
                </p>
                <p className="pt-1.5 text-xs leading-relaxed text-[var(--tasks-text-secondary)]">
                  There is no reliable device record for this interval. You can add a note if you
                  remember what happened.
                </p>
              </div>

              <div className="divide-y divide-[var(--tasks-divider)] border-y border-[var(--tasks-divider)] text-xs">
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-[var(--tasks-text-secondary)]">Device state</span>
                  <span className="font-medium text-[var(--tasks-text-primary)]">
                    {gap.coverageState === "UNAVAILABLE" ? "Collector unavailable" : "Unknown"}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2.5">
                  <span className="text-[var(--tasks-text-secondary)]">Recorded active time</span>
                  <span className="font-medium text-[var(--tasks-text-primary)]">Unavailable</span>
                </div>
              </div>

              <div className="space-y-4">
                <h3 className="text-sm font-semibold text-[var(--tasks-text-primary)]">
                  Your explanation
                </h3>

                <div className="space-y-1.5">
                  <label htmlFor="gap-reason-select" className="block text-xs text-[var(--tasks-text-secondary)]">
                    Reason
                  </label>
                  <select
                    id="gap-reason-select"
                    value={gapReasonCode}
                    onChange={(e) => setGapReasonCode(e.target.value as GapReasonCode)}
                    className="w-full rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-3 py-2 text-xs text-[var(--tasks-text-primary)] focus:border-[var(--tasks-accent)] focus:outline-none"
                  >
                    {GAP_REASON_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="gap-note-input" className="block text-xs text-[var(--tasks-text-secondary)]">
                    Note (optional)
                  </label>
                  <textarea
                    id="gap-note-input"
                    rows={3}
                    maxLength={1000}
                    value={gapNote}
                    onChange={(e) => setGapNote(e.target.value)}
                    placeholder="Lunch break away from desk"
                    className="w-full rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-3 py-2 text-xs text-[var(--tasks-text-primary)] placeholder:text-[var(--tasks-text-secondary)]/60 focus:border-[var(--tasks-accent)] focus:outline-none"
                  />
                  <p className="text-[11px] text-[var(--tasks-text-secondary)]">
                    Your note stays separate from the device record.
                  </p>
                </div>
              </div>
            </form>
          )}

          {/* 2. ACTIVITY DETAILS DRAWER (Matches Details-dark/light.png) */}
          {block && mode === "details" && (
            <>
              {(() => {
                const mod = block.modality.primary?.value ?? "unknown";
                const meta = getModalityMeta(mod);
                const visual = getBlockVisualMeta(block);
                const appDisplay = block.isAfkBlock
                  ? "Away"
                  : formatFriendlyAppName(block.primaryApplication);
                const unobservedMs = Math.max(
                  0,
                  block.wallClockDurationMs - block.observedActiveDurationMs,
                );
                const matchedRuleLabel =
                  block.matchedSystemRuleId ||
                  block.ruleDecisions?.find((d) => d.outcome.startsWith("won_"))?.ruleName ||
                  (block.modality.primary?.provenance === "USER_OVERRIDE"
                    ? "Manual interval correction"
                    : "None matched");

                return (
                  <>
                    {/* Headline & Meta Subtitle */}
                    <div className="space-y-1.5">
                      <h2 className="text-xl font-semibold tracking-tight break-words text-[var(--tasks-text-primary)]">
                        {getBlockHeadline(block)}
                      </h2>
                      <div className="flex items-center gap-2 text-xs text-[var(--tasks-text-secondary)]">
                        <span
                          className="inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px]"
                          style={{ backgroundColor: visual.bgVar, color: visual.colorVar }}
                          aria-hidden="true"
                        >
                          <TimelineCategoryIcon kind={visual.icon} className="h-3 w-3" />
                        </span>
                        <span className="font-mono tabular-nums">
                          {appDisplay} · {formatClockTime(block.startTime, timezone)}–
                          {formatClockTime(block.endTime, timezone)} ·{" "}
                          {formatCompactDuration(block.wallClockDurationMs)}
                        </span>
                      </div>
                    </div>

                    {/* Elapsed / Observed Active / Unobserved Metrics */}
                    <div className="divide-y divide-[var(--tasks-divider)] border-y border-[var(--tasks-divider)] text-xs">
                      <div className="flex items-center justify-between py-2.5">
                        <span className="text-[var(--tasks-text-secondary)]">Elapsed</span>
                        <span className="font-medium tabular-nums">
                          {formatElapsedPrecision(block.wallClockDurationMs)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-2.5">
                        <span className="text-[var(--tasks-text-secondary)]">Observed active</span>
                        <span className="font-medium tabular-nums">
                          {formatElapsedPrecision(block.observedActiveDurationMs)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-2.5">
                        <span className="text-[var(--tasks-text-secondary)]">
                          Unobserved within interval
                        </span>
                        <span className="font-medium tabular-nums">
                          {formatElapsedPrecision(unobservedMs)}
                        </span>
                      </div>
                    </div>

                    {/* Why this label? */}
                    <section className="space-y-2.5">
                      <h3 className="text-sm font-semibold text-[var(--tasks-text-primary)]">
                        Why this label?
                      </h3>
                      <div className="divide-y divide-[var(--tasks-divider)]/70 border-b border-[var(--tasks-divider)] text-xs">
                        <div className="flex items-center justify-between gap-4 py-2.5">
                          <span className="text-[var(--tasks-text-secondary)]">Category</span>
                          <span className="inline-flex items-center gap-2 font-medium">
                            <span
                              className="inline-block h-2 w-2 rounded-full"
                              style={{ backgroundColor: visual.colorVar }}
                              aria-hidden="true"
                            />
                            {visual.subLabel && visual.subLabel !== meta.label
                              ? `${meta.label} (${visual.subLabel})`
                              : meta.label}
                          </span>
                        </div>
                        {block.isAudible && (
                          <div className="flex items-center justify-between gap-4 py-2.5">
                            <span className="text-[var(--tasks-text-secondary)]">Media state</span>
                            <span className="font-medium text-[var(--timeline-cat-media)]">
                              Playing audio
                            </span>
                          </div>
                        )}
                        <div className="flex items-center justify-between gap-4 py-2.5">
                          <span className="text-[var(--tasks-text-secondary)]">Source</span>
                          <span className="font-medium">
                            {formatProvenanceLabel(block.modality.primary?.provenance)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-4 py-2.5">
                          <span className="text-[var(--tasks-text-secondary)]">Matched rule</span>
                          <span className="font-mono text-[11px] text-[var(--tasks-text-primary)] text-right truncate max-w-[260px]">
                            {matchedRuleLabel}
                          </span>
                        </div>
                        {block.domain && (
                          <div className="flex items-center justify-between gap-4 py-2.5">
                            <span className="text-[var(--tasks-text-secondary)]">Domain</span>
                            <span className="font-mono text-[11px] font-medium text-right truncate max-w-[260px]">
                              {block.domain}
                            </span>
                          </div>
                        )}
                      </div>
                    </section>

                    {/* Background Audible Media if present */}
                    {block.secondaryAudio && block.secondaryAudio.length > 0 && (
                      <section className="space-y-1.5 text-xs">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-semibold">Background audio</h3>
                          <span className="text-[11px] text-[var(--tasks-text-secondary)]">
                            Not double-counted
                          </span>
                        </div>
                        {block.secondaryAudio.map((audio, i) => (
                          <div
                            key={`${audio.domain ?? audio.application}-${i}`}
                            className="flex items-center justify-between gap-2 text-[var(--tasks-text-secondary)]"
                          >
                            <span className="truncate">
                              {audio.domain || audio.application} · {audio.title || "Playing audio"}
                            </span>
                            <span className="shrink-0 font-mono tabular-nums">
                              {formatCompactDuration(audio.durationMs)}
                            </span>
                          </div>
                        ))}
                      </section>
                    )}

                    {/* Task Association (Matches Details-dark/light.png) */}
                    {!block.isAfkBlock && (
                      <section className="space-y-2.5 border-b border-[var(--tasks-divider)] pb-4">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-[var(--tasks-text-primary)]">
                            Task association
                          </h3>
                          {block.intentLink?.taskId && (
                            <button
                              type="button"
                              disabled={unlinkTask.isPending}
                              onClick={handleUnlinkTask}
                              className="text-xs font-medium text-[var(--tasks-late)] hover:underline disabled:opacity-50"
                            >
                              {unlinkTask.isPending ? "Unlinking..." : "Unlink"}
                            </button>
                          )}
                        </div>

                        {block.intentLink?.taskId ? (
                          <div className="rounded-lg border border-[var(--tasks-accent)]/40 bg-[var(--tasks-selected)]/40 px-3 py-2 text-xs font-medium">
                            {block.intentLink.taskTitle || `Task #${block.intentLink.taskId}`}
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-[var(--tasks-text-secondary)]">
                                No task assigned
                              </span>
                              <button
                                type="button"
                                onClick={() => setTaskPickerOpen((v) => !v)}
                                className="font-medium text-[var(--tasks-accent)] hover:underline"
                              >
                                {taskPickerOpen ? "Close" : "Link a task"}
                              </button>
                            </div>

                            {taskPickerOpen && (
                              <div className="space-y-2">
                                <input
                                  type="search"
                                  value={taskSearch}
                                  onChange={(e) => setTaskSearch(e.target.value)}
                                  placeholder="Search tasks..."
                                  className="w-full rounded-md border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-2.5 py-1.5 text-xs placeholder:text-[var(--tasks-text-secondary)]/60 focus:border-[var(--tasks-accent)] focus:outline-none"
                                />
                                <div className="max-h-36 overflow-y-auto divide-y divide-[var(--tasks-divider)]/60 rounded-md border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)]">
                                  {filteredTasks.length > 0 ? (
                                    filteredTasks.map((t) => (
                                      <button
                                        key={t.id}
                                        type="button"
                                        disabled={linkTask.isPending}
                                        onClick={() => handleLinkTask(t.id)}
                                        className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left text-xs hover:bg-[var(--tasks-card)] disabled:opacity-50"
                                      >
                                        <span className="truncate">{t.title}</span>
                                        <span className="shrink-0 text-[11px] font-medium text-[var(--tasks-accent)]">
                                          Link
                                        </span>
                                      </button>
                                    ))
                                  ) : (
                                    <p className="px-3 py-2 text-xs text-[var(--tasks-text-secondary)]">
                                      {tasksQuery.isLoading ? "Loading tasks..." : "No matching tasks."}
                                    </p>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </section>
                    )}

                    {/* Collapsible Technical Evidence */}
                    <div>
                      <button
                        type="button"
                        aria-expanded={techOpen}
                        onClick={() => setTechOpen((v) => !v)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--tasks-text-secondary)] hover:text-[var(--tasks-text-primary)]"
                      >
                        <ChevronRight
                          className={`h-3.5 w-3.5 transition-transform ${techOpen ? "rotate-90" : ""}`}
                        />
                        <span>Technical evidence</span>
                      </button>

                      {techOpen && (
                        <div className="mt-3 rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] p-3.5 space-y-2 text-xs">
                          <div className="flex justify-between gap-2">
                            <span className="text-[var(--tasks-text-secondary)]">Process</span>
                            <span className="font-mono text-[11px]">{block.primaryApplication}</span>
                          </div>
                          {block.cleanTitle && (
                            <div className="flex justify-between gap-2">
                              <span className="text-[var(--tasks-text-secondary)]">Window title</span>
                              <span className="text-[11px] text-right truncate max-w-[260px]">
                                {block.cleanTitle}
                              </span>
                            </div>
                          )}
                          {block.sanitizedUrl && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[var(--tasks-text-secondary)] shrink-0">URL</span>
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-mono text-[11px] truncate">{block.sanitizedUrl}</span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyUrl(block.sanitizedUrl!)}
                                  className="shrink-0 text-[10px] font-medium text-[var(--tasks-accent)] hover:underline"
                                >
                                  {copiedUrl ? "Copied" : "Copy"}
                                </button>
                              </div>
                            </div>
                          )}
                          <div className="flex justify-between gap-2">
                            <span className="text-[var(--tasks-text-secondary)]">Source channel</span>
                            <span className="text-[11px]">
                              {formatChannelLabel(block.sourceChannel)} ({block.rawEventCount} events)
                            </span>
                          </div>
                          {block.ruleDecisions && block.ruleDecisions.length > 0 && (
                            <div className="pt-2 border-t border-[var(--tasks-divider)] space-y-1">
                              <span className="text-[11px] text-[var(--tasks-text-secondary)]">
                                Rule evaluations
                              </span>
                              {block.ruleDecisions.map((d, i) => (
                                <div key={`${d.ruleId}-${i}`} className="flex justify-between text-[11px]">
                                  <span className="truncate">{d.ruleName} (#{d.priority})</span>
                                  <span className="text-[var(--tasks-accent)]">{d.outcome}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </>
          )}

          {/* 3. CORRECT THIS INTERVAL DRAWER (Matches Correction-dark/light.png) */}
          {block && mode === "correction" && (
            <form id="block-correction-form" onSubmit={handleSaveCorrection} className="space-y-5">
              {(() => {
                const mod = block.modality.primary?.value ?? "unknown";
                const meta = getModalityMeta(mod);
                const appDisplay = formatFriendlyAppName(block.primaryApplication);
                return (
                  <div className="flex items-center gap-2 text-xs text-[var(--tasks-text-secondary)]">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-[3px]"
                      style={{ backgroundColor: meta.colorVar }}
                      aria-hidden="true"
                    />
                    <span className="font-mono tabular-nums">
                      {appDisplay} · {formatClockTime(block.startTime, timezone)}–
                      {formatClockTime(block.endTime, timezone)} ·{" "}
                      {formatCompactDuration(block.wallClockDurationMs)}
                    </span>
                  </div>
                );
              })()}

              <div className="space-y-1.5">
                <label htmlFor="corr-modality" className="block text-xs font-medium text-[var(--tasks-text-secondary)]">
                  Category
                </label>
                <select
                  id="corr-modality"
                  value={corrModality}
                  onChange={(e) => {
                    const nextMod = e.target.value;
                    setCorrModality(nextMod);
                    const allowed = PERMITTED_TYPES_BY_FAMILY[nextMod] ?? [];
                    if (corrType && !allowed.includes(corrType)) {
                      setCorrType("");
                    }
                  }}
                  className="w-full rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-3 py-2 text-xs focus:border-[var(--tasks-accent)] focus:outline-none"
                >
                  {USER_ASSIGNABLE_MODALITIES.map((m) => (
                    <option key={m} value={m}>
                      {getModalityMeta(m).label}
                    </option>
                  ))}
                </select>
              </div>

              {permittedCorrTypes.length > 0 && (
                <div className="space-y-1.5">
                  <label htmlFor="corr-type" className="block text-xs font-medium text-[var(--tasks-text-secondary)]">
                    Activity type
                  </label>
                  <select
                    id="corr-type"
                    value={corrType}
                    onChange={(e) => setCorrType(e.target.value)}
                    className="w-full rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-3 py-2 text-xs focus:border-[var(--tasks-accent)] focus:outline-none"
                  >
                    <option value="">Unspecified for category</option>
                    {permittedCorrTypes.map((t) => (
                      <option key={t} value={t}>
                        {ACTIVITY_TYPE_LABELS[t] ?? t}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="corr-context" className="block text-xs font-medium text-[var(--tasks-text-secondary)]">
                  Context
                </label>
                <input
                  id="corr-context"
                  type="text"
                  maxLength={200}
                  value={corrContext}
                  onChange={(e) => setCorrContext(e.target.value)}
                  placeholder="React Query"
                  className="w-full rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-3 py-2 text-xs focus:border-[var(--tasks-accent)] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="corr-reason" className="block text-xs font-medium text-[var(--tasks-text-secondary)]">
                  Reason note (optional)
                </label>
                <input
                  id="corr-reason"
                  type="text"
                  maxLength={1000}
                  value={corrReason}
                  onChange={(e) => setCorrReason(e.target.value)}
                  placeholder="Why was this corrected?"
                  className="w-full rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-3 py-2 text-xs focus:border-[var(--tasks-accent)] focus:outline-none"
                />
              </div>

              {/* Scope Callout Box */}
              <div className="rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)]/70 p-3.5 space-y-1 text-xs">
                <p className="font-semibold text-[var(--tasks-text-primary)]">
                  Only this interval changes
                </p>
                <p className="leading-relaxed text-[var(--tasks-text-secondary)]">
                  The original recording stays intact. Your correction updates how this interval is
                  classified here and in Breakdown.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--tasks-text-secondary)]">
                <span>Want this to happen again?</span>
                <button
                  type="button"
                  onClick={triggerNewRuleFromBlock}
                  className="font-medium text-[var(--tasks-accent)] hover:underline"
                >
                  Create a separate rule
                </button>
              </div>

              {overlappingOverrides.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[var(--tasks-divider)]">
                  <h4 className="text-xs font-semibold text-[var(--tasks-text-secondary)]">
                    Active manual overrides on this interval
                  </h4>
                  <ul className="space-y-1.5">
                    {overlappingOverrides.map((ov) => (
                      <li
                        key={ov.id}
                        className="flex items-center justify-between gap-2 rounded-md border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-3 py-1.5 text-xs"
                      >
                        <span className="truncate">
                          {ov.targetClaimType}: <strong className="font-medium">{ov.overriddenValue}</strong>
                        </span>
                        <button
                          type="button"
                          disabled={deleteOverride.isPending}
                          onClick={() => deleteOverride.mutate(ov.id)}
                          className="shrink-0 text-[11px] font-medium text-[var(--tasks-late)] hover:underline disabled:opacity-50"
                        >
                          Revert
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </form>
          )}
        </div>

        {/* Drawer Sticky Footer */}
        <footer className="px-6 py-4 border-t border-[var(--tasks-divider)] bg-[var(--tasks-card)] flex items-center gap-3">
          {gap ? (
            <>
              <button
                type="submit"
                form="gap-explain-form"
                disabled={explainGap.isPending}
                className="rounded-lg bg-[var(--tasks-button-bg)] px-4 py-2 text-xs font-semibold text-[var(--tasks-button-text)] hover:opacity-95 disabled:opacity-50"
              >
                {explainGap.isPending ? "Saving..." : "Save note"}
              </button>
              <button
                type="button"
                onClick={handleCloseClick}
                className="rounded-lg border border-[var(--tasks-divider)] px-4 py-2 text-xs font-medium text-[var(--tasks-text-secondary)] hover:text-[var(--tasks-text-primary)]"
              >
                Skip
              </button>
            </>
          ) : block && mode === "details" ? (
            <>
              <button
                type="button"
                disabled={block.isAfkBlock}
                onClick={() => setMode("correction")}
                className="rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-4 py-2 text-xs font-medium text-[var(--tasks-text-primary)] hover:bg-[var(--tasks-sidebar)] disabled:opacity-40"
              >
                {block.isAfkBlock ? "OS Away locked" : "Correct this interval"}
              </button>
              <button
                type="button"
                onClick={triggerNewRuleFromBlock}
                disabled={block.isAfkBlock}
                className="text-xs font-medium text-[var(--tasks-accent)] hover:underline disabled:opacity-40"
              >
                Create a rule
              </button>
            </>
          ) : (
            <div className="flex w-full items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setMode("details")}
                className="rounded-lg border border-[var(--tasks-divider)] px-4 py-2 text-xs font-medium text-[var(--tasks-text-secondary)] hover:text-[var(--tasks-text-primary)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="block-correction-form"
                disabled={atomicCorrection.isPending}
                className="rounded-lg bg-[var(--tasks-button-bg)] px-4 py-2 text-xs font-semibold text-[var(--tasks-button-text)] hover:opacity-95 disabled:opacity-50"
              >
                {atomicCorrection.isPending ? "Saving..." : "Save correction"}
              </button>
            </div>
          )}
        </footer>
      </div>
    </div>
  );
}
