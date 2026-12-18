"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Sparkles, X, Battery, BatteryCharging, BatteryLow, Check } from "lucide-react";
import { createCheckIn, deliverPromptEvent, resolvePromptEvent } from "@features/sessions/api/client";
import { sessionQueries } from "@features/sessions/api/queries";
import { updateTask } from "../api/client";
import { taskQueries } from "../api/queries";
import { analyticsQueries } from "@features/analytics";
import { useQueryClient } from "@tanstack/react-query";

interface FocusReflectionModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: {
    id: string;
    taskId?: string | null;
    taskTitle?: string | null;
    durationSeconds?: number | null;
  } | null;
}

const ASSESSMENTS = [
  { id: "deep_focus", label: "Deep Flow", desc: "Immersion & high clarity" },
  { id: "useful_not_productive", label: "Good Progress", desc: "Steady forward momentum" },
  { id: "distracted", label: "Distracted", desc: "Context switching / tangents" },
  { id: "blocked", label: "Blocked", desc: "Hit technical wall or bottleneck" },
] as const;

export function FocusReflectionModal({ isOpen, onClose, session }: FocusReflectionModalProps) {
  const queryClient = useQueryClient();
  // No pre-selected answers (rule 6): an unset question stays unset until
  // the user picks it — the server must never receive an answer nobody gave.
  const [selectedAssessment, setSelectedAssessment] = useState<string | null>(null);
  const [energy, setEnergy] = useState<"low" | "medium" | "high" | null>(null);
  const [outcome, setOutcome] = useState("");
  const [markTaskDone, setMarkTaskDone] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Delivered-prompt correlation for the honest skip/answered denominator:
  // opening this debrief delivers a SESSION_DEBRIEF prompt, and the submit
  // (ANSWERED via promptEventId) or skip (SKIPPED endpoint) closes it.
  const [promptEventId, setPromptEventId] = useState<string | null>(null);

  const sessionId = session?.id ?? null;

  useEffect(() => {
    if (!isOpen || !sessionId) return;
    let cancelled = false;
    setPromptEventId(null);
    deliverPromptEvent({ type: "SESSION_DEBRIEF", refId: sessionId })
      .then((record) => {
        if (!cancelled) setPromptEventId(record.id);
      })
      .catch(() => {
        // Degraded honestly: without a delivered row there is nothing to
        // correlate; the reflection still saves without promptEventId.
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, sessionId]);

  if (!isOpen || !session) return null;

  const durationMins = session.durationSeconds
    ? Math.max(1, Math.round(session.durationSeconds / 60))
    : 1;

  // At least one question the user actually answered, else nothing to save —
  // the button stays off so an accidental tap can't record machine answers.
  const hasAnswered =
    selectedAssessment !== null ||
    energy !== null ||
    outcome.trim().length > 0 ||
    markTaskDone;

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!hasAnswered || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      if (markTaskDone && session.taskId) {
        try {
          await updateTask(session.taskId, { status: "done" });
        } catch (e) {
          console.error("Failed to mark task done:", e);
        }
      }

      // Store only what the user actually said (rule 1): no fabricated
      // intent/progress/productive derivations, no "Blocked during session"
      // placeholder text, eventType states which surface produced it.
      await createCheckIn({
        workSessionId: session.id,
        taskId: session.taskId || null,
        eventType: "FOCUS_DEBRIEF",
        activityAssessment: selectedAssessment,
        energy,
        blocker: selectedAssessment === "blocked" ? outcome.trim() || null : null,
        outcome: outcome.trim() || null,
        source: "web_focus_ended",
        questionVersion: "v1",
        promptEventId,
      });
      // Invalidation through feature factories (never ad-hoc key strings):
      // sessions.all() covers lists + active + check-ins/amendments.
      queryClient.invalidateQueries({ queryKey: analyticsQueries.all() });
      queryClient.invalidateQueries({ queryKey: sessionQueries.all() });
      queryClient.invalidateQueries({ queryKey: taskQueries.lists() });
      queryClient.invalidateQueries({ queryKey: taskQueries.details() });
      setPromptEventId(null);
      onClose();
    } catch (err) {
      console.error("Failed to save focus reflection:", err);
      // Keep the modal open so the reflection is not silently lost.
      setSubmitError("Could not save this reflection. Check your connection and try again — your notes above are preserved.");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Skip (one tap, DR-5): record delivered+skipped for the denominator, then
  // close instantly. Nothing here fabricates a check-in row.
  const handleSkip = async () => {
    if (promptEventId) {
      try {
        await resolvePromptEvent(promptEventId, { resolution: "SKIPPED" });
      } catch {
        // Lifecycle best-effort; the close itself must not be blocked.
      }
      setPromptEventId(null);
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="w-full max-w-md rounded-2xl border border-[var(--border-default)] bg-[var(--surface-overlay)] shadow-2xl p-6 relative overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Hairline top accent — one quiet line, no rainbow */}
        <div className="absolute top-0 inset-x-0 h-px bg-[var(--border-default)]" />

        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 rounded-lg text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-3)] transition-colors cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--border-strong)]"
        >
          <X size={16} />
        </button>

        {/* Header */}
        <div className="space-y-1.5 mb-5">
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
            <Sparkles size={13} className="text-amber-400" />
            <span>Focus debrief</span>
          </div>
          <h2 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
            {durationMins}m focus debrief
          </h2>
          {session.taskTitle && (
            <p className="text-xs text-[var(--text-tertiary)] truncate max-w-[340px]">
              Task: <span className="text-[var(--text-secondary)] font-medium">{session.taskTitle}</span>
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Dual-Confirmation Task Completion Affordance */}
          {session.taskId && (
            <div className="p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-[var(--text-primary)]">
                  Did this session complete the task?
                </div>
                <div className="text-[11px] text-[var(--text-tertiary)] truncate">
                  {session.taskTitle || "Linked task"}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={markTaskDone}
                aria-label="Mark task complete"
                onClick={() => setMarkTaskDone((prev) => !prev)}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                  markTaskDone ? "bg-[var(--color-success)]" : "bg-[var(--surface-4)]"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                    markTaskDone ? "translate-x-4" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          )}

          {/* Assessment Grid */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              How did this focus block feel?
            </label>
            <div className="grid grid-cols-2 gap-2">
              {ASSESSMENTS.map((item) => {
                const isSelected = selectedAssessment === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setSelectedAssessment(item.id)}
                    className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--border-strong)] ${
                      isSelected
                        ? "border-[var(--text-primary)] bg-[var(--surface-3)] shadow-sm"
                        : "border-[var(--border-subtle)] bg-[var(--surface-2)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-3)] text-[var(--text-tertiary)]"
                    }`}
                  >
                    <div className="text-xs font-semibold text-[var(--text-primary)]">{item.label}</div>
                    <div className="text-[10px] text-[var(--text-tertiary)] leading-tight mt-0.5">{item.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Energy Level */}
          <div className="space-y-2">
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Current Energy Level
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "high", label: "High", icon: BatteryCharging },
                  { id: "medium", label: "Medium", icon: Battery },
                  { id: "low", label: "Low", icon: BatteryLow },
                ] as const
              ).map((lvl) => {
                const isSelected = energy === lvl.id;
                const Icon = lvl.icon;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setEnergy(lvl.id)}
                    className={`py-2 px-3 rounded-xl border flex items-center justify-center gap-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--border-strong)] ${
                      isSelected
                        ? "border-[var(--text-primary)] bg-[var(--surface-3)] text-[var(--text-primary)]"
                        : "border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--text-tertiary)] hover:border-[var(--border-strong)] hover:text-[var(--text-secondary)]"
                    }`}
                  >
                    <Icon size={14} />
                    <span>{lvl.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Notes / Debrief */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Accomplishments & Debrief Notes <span className="text-[10px] text-[var(--text-tertiary)]">(optional)</span>
              </label>
              <span className={`text-[10px] ${outcome.length >= 480 ? "text-amber-400 font-semibold" : "text-[var(--text-tertiary)]"}`}>
                {outcome.length}/500
              </span>
            </div>
            <textarea
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
              maxLength={500}
              placeholder="What did you get done? Any unexpected findings or blockers?"
              rows={3}
              className="w-full px-3 py-2 text-xs rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-2)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--border-strong)] transition-colors resize-none"
            />
          </div>

          {/* Submit error (kept visible instead of silently discarding) */}
          {submitError && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">
              {submitError}
            </p>
          )}

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleSkip}
              className="px-3.5 py-2 text-xs font-medium text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition-colors cursor-pointer"
            >
              Skip
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !hasAnswered}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl bg-[var(--text-primary)] text-[var(--surface-0)] hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-xs"
            >
              <CheckCircle2 size={13} />
              <span>{isSubmitting ? "Saving..." : "Complete Reflection"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
