"use client";

import React, { useEffect, useState } from "react";
import type { RuleConditionInput } from "@repo/validation";
import type { UserActivityRule } from "@features/settings/types";
import {
  useCreateActivityRule,
  useUpdateActivityRule,
} from "@features/settings/api/mutations";
import { ChevronRight, Plus, X } from "lucide-react";
import { previewActivityRule, type RulePreviewResponse } from "../api/client";
import {
  ACTIVITY_TYPE_LABELS,
  PERMITTED_TYPES_BY_FAMILY,
  USER_ASSIGNABLE_MODALITIES,
  getModalityMeta,
} from "./timeline-theme";
import type { RuleDraftFromBlock } from "./timeline-drawer";

interface CreateRuleModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  editingRule?: UserActivityRule | null;
  duplicateMode?: boolean;
  initialDraft?: RuleDraftFromBlock | null;
}

function extractInitialConditions(rule: UserActivityRule): RuleConditionInput[] {
  if (Array.isArray(rule.conditionJson) && rule.conditionJson.length > 0) {
    return rule.conditionJson;
  }
  const derived: RuleConditionInput[] = [];
  if (rule.domainPattern) {
    derived.push({ field: "domain", operator: "regex", value: rule.domainPattern });
  }
  if (rule.applicationPattern) {
    derived.push({ field: "application", operator: "regex", value: rule.applicationPattern });
  }
  if (rule.urlPattern) {
    derived.push({ field: "url", operator: "regex", value: rule.urlPattern });
  }
  if (rule.titlePattern) {
    derived.push({ field: "title", operator: "regex", value: rule.titlePattern });
  }
  return derived.length > 0 ? derived : [{ field: "domain", operator: "equals", value: "" }];
}

export function CreateRuleModal({
  open,
  onClose,
  onSuccess,
  editingRule = null,
  duplicateMode = false,
  initialDraft = null,
}: CreateRuleModalProps) {
  const createRule = useCreateActivityRule();
  const updateRule = useUpdateActivityRule();

  const [name, setName] = useState("");
  const [priority, setPriority] = useState<string>("50");
  const [isEnabled, setIsEnabled] = useState(true);
  const [conditions, setConditions] = useState<RuleConditionInput[]>([
    { field: "domain", operator: "equals", value: "" },
  ]);
  const [assignedModality, setAssignedModality] = useState<string>("reading_research");
  const [assignedActivityType, setAssignedActivityType] = useState<string>("");
  const [assignedContext, setAssignedContext] = useState("");
  const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);
  const [applicationPattern, setApplicationPattern] = useState("");
  const [domainPattern, setDomainPattern] = useState("");
  const [urlPattern, setUrlPattern] = useState("");
  const [titlePattern, setTitlePattern] = useState("");

  const [formError, setFormError] = useState<string | null>(null);
  const [preview, setPreview] = useState<RulePreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const isEdit = Boolean(editingRule && !duplicateMode);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setPreview(null);
    setPreviewError(null);

    if (editingRule) {
      setName(duplicateMode ? `${editingRule.name} (Copy)` : editingRule.name);
      setPriority(String(editingRule.priority));
      setIsEnabled(editingRule.isEnabled);
      setConditions(extractInitialConditions(editingRule));
      setAssignedModality(editingRule.assignedModality || "reading_research");
      setAssignedActivityType(editingRule.assignedActivityType || "");
      setAssignedContext(editingRule.assignedContext || "");
      setApplicationPattern(editingRule.applicationPattern || "");
      setDomainPattern(editingRule.domainPattern || "");
      setUrlPattern(editingRule.urlPattern || "");
      setTitlePattern(editingRule.titlePattern || "");
      setShowAdvancedOptions(
        Boolean(
          !editingRule.conditionJson?.length &&
            (editingRule.applicationPattern ||
              editingRule.domainPattern ||
              editingRule.urlPattern ||
              editingRule.titlePattern),
        ),
      );
      return;
    }

    if (initialDraft) {
      setName(initialDraft.name);
      setPriority("40");
      setIsEnabled(true);
      setConditions(
        initialDraft.conditions.length > 0
          ? initialDraft.conditions
          : [{ field: "domain", operator: "equals", value: "" }],
      );
      setAssignedModality(initialDraft.assignedModality || "development");
      setAssignedActivityType(initialDraft.assignedActivityType || "");
      setAssignedContext(initialDraft.assignedContext || "");
      setApplicationPattern("");
      setDomainPattern("");
      setUrlPattern("");
      setTitlePattern("");
      setShowAdvancedOptions(false);
      return;
    }

    setName("");
    setPriority("50");
    setIsEnabled(true);
    setConditions([{ field: "domain", operator: "equals", value: "" }]);
    setAssignedModality("reading_research");
    setAssignedActivityType("");
    setAssignedContext("");
    setApplicationPattern("");
    setDomainPattern("");
    setUrlPattern("");
    setTitlePattern("");
    setShowAdvancedOptions(false);
  }, [open, editingRule, duplicateMode, initialDraft]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const validConditions = conditions.filter((c) => c.value.trim().length > 0);
  const parsedPriority = Number.parseInt(priority, 10);
  const normalizedPriority =
    Number.isFinite(parsedPriority) && parsedPriority >= 0 ? parsedPriority : 50;

  useEffect(() => {
    if (!open) return;
    const hasAdvanced =
      applicationPattern.trim() ||
      domainPattern.trim() ||
      urlPattern.trim() ||
      titlePattern.trim();

    if (validConditions.length === 0 && !hasAdvanced) {
      setPreview(null);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setPreviewLoading(true);
      setPreviewError(null);
      try {
        const res = await previewActivityRule({
          ruleId: isEdit ? editingRule?.id : undefined,
          name: name.trim() || "Draft rule",
          priority: normalizedPriority,
          isEnabled,
          conditions: validConditions.length > 0 ? validConditions : null,
          applicationPattern: applicationPattern.trim() || null,
          domainPattern: domainPattern.trim() || null,
          urlPattern: urlPattern.trim() || null,
          titlePattern: titlePattern.trim() || null,
          assignedModality: (assignedModality as never) || null,
          assignedActivityType: assignedActivityType ? (assignedActivityType as never) : null,
          assignedContext: assignedContext.trim() || null,
          lookbackDays: 14,
        });
        if (!cancelled) setPreview(res);
      } catch (err) {
        if (!cancelled) {
          setPreviewError(err instanceof Error ? err.message : "Preview check failed");
        }
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    open,
    isEdit,
    editingRule?.id,
    name,
    normalizedPriority,
    isEnabled,
    assignedModality,
    assignedActivityType,
    assignedContext,
    applicationPattern,
    domainPattern,
    urlPattern,
    titlePattern,
    validConditions.length,
    conditions,
  ]);

  if (!open) return null;

  const permittedTypes = PERMITTED_TYPES_BY_FAMILY[assignedModality] ?? [];
  const isSubmitting = createRule.isPending || updateRule.isPending;

  const handleConditionChange = (idx: number, patch: Partial<RuleConditionInput>) => {
    setConditions((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!name.trim()) {
      setFormError("Rule name is required.");
      return;
    }

    const hasRegex =
      applicationPattern.trim() ||
      domainPattern.trim() ||
      urlPattern.trim() ||
      titlePattern.trim();

    if (validConditions.length === 0 && !hasRegex) {
      setFormError("Add at least one non-empty condition or regex matcher.");
      return;
    }

    if (!assignedModality && !assignedContext.trim()) {
      setFormError("Select a category or enter a context label.");
      return;
    }

    try {
      const payload = {
        name: name.trim(),
        priority: normalizedPriority,
        isEnabled,
        conditions: validConditions.length > 0 ? validConditions : null,
        applicationPattern: applicationPattern.trim() || null,
        domainPattern: domainPattern.trim() || null,
        urlPattern: urlPattern.trim() || null,
        titlePattern: titlePattern.trim() || null,
        assignedModality: (assignedModality as never) || null,
        assignedActivityType: assignedActivityType ? (assignedActivityType as never) : null,
        assignedContext: assignedContext.trim() || null,
      };

      if (isEdit && editingRule) {
        await updateRule.mutateAsync({ id: editingRule.id, data: payload as never });
      } else {
        await createRule.mutateAsync(payload as never);
      }

      onSuccess?.();
      onClose();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save rule");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? "Edit rule" : "New rule"}
        onClick={(e) => e.stopPropagation()}
        className="flex flex-col max-h-[90vh] w-full max-w-[560px] rounded-xl border border-[var(--tasks-divider)] bg-[var(--tasks-card)] shadow-2xl text-[var(--tasks-text-primary)] overflow-hidden"
      >
        {/* Header */}
        <header className="flex items-center justify-between gap-3 px-6 py-4 border-b border-[var(--tasks-divider)]">
          <h2 className="text-base font-semibold">
            {isEdit ? "Edit rule" : duplicateMode ? "Duplicate rule" : "New rule"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--tasks-text-secondary)] hover:text-[var(--tasks-text-primary)] hover:bg-[var(--tasks-canvas)]"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Body */}
        <form id="create-edit-rule-form" onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {formError && (
            <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400">
              {formError}
            </div>
          )}

          {/* Name */}
          <div className="space-y-1.5">
            <label htmlFor="rule-name-input" className="block text-xs font-medium text-[var(--tasks-text-secondary)]">
              Name
            </label>
            <input
              id="rule-name-input"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="React Query documentation"
              className="w-full rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-3 py-2 text-xs text-[var(--tasks-text-primary)] focus:border-[var(--tasks-accent)] focus:outline-none"
            />
          </div>

          {/* Conditions */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[var(--tasks-text-secondary)]">
                When all conditions match
              </span>
              <button
                type="button"
                onClick={() =>
                  setConditions((prev) => [
                    ...prev,
                    { field: "url", operator: "contains", value: "" },
                  ])
                }
                disabled={conditions.length >= 8}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--tasks-accent)] hover:underline disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add condition</span>
              </button>
            </div>

            <div className="space-y-2">
              {conditions.map((cond, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                  <select
                    aria-label={`Condition ${idx + 1} field`}
                    value={cond.field}
                    onChange={(e) =>
                      handleConditionChange(idx, { field: e.target.value as RuleConditionInput["field"] })
                    }
                    className="col-span-4 sm:col-span-3 rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-2.5 py-2 text-xs"
                  >
                    <option value="domain">Domain</option>
                    <option value="url">URL</option>
                    <option value="path">Path</option>
                    <option value="application">Application</option>
                    <option value="title">Title</option>
                  </select>

                  <select
                    aria-label={`Condition ${idx + 1} operator`}
                    value={cond.operator}
                    onChange={(e) =>
                      handleConditionChange(idx, {
                        operator: e.target.value as RuleConditionInput["operator"],
                      })
                    }
                    className="col-span-4 sm:col-span-3 rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-2.5 py-2 text-xs"
                  >
                    <option value="equals">is</option>
                    <option value="contains">contains</option>
                    <option value="startsWith">starts with</option>
                    <option value="regex">matches regex</option>
                  </select>

                  <input
                    aria-label={`Condition ${idx + 1} value`}
                    type="text"
                    value={cond.value}
                    onChange={(e) => handleConditionChange(idx, { value: e.target.value })}
                    placeholder={cond.field === "domain" ? "typescriptlang.org" : "/docs/handbook/"}
                    className="col-span-10 sm:col-span-5 rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-3 py-2 text-xs font-mono focus:border-[var(--tasks-accent)] focus:outline-none"
                  />

                  <button
                    type="button"
                    aria-label={`Remove condition ${idx + 1}`}
                    disabled={conditions.length <= 1}
                    onClick={() => setConditions((prev) => prev.filter((_, i) => i !== idx))}
                    className="col-span-2 sm:col-span-1 inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--tasks-text-secondary)] hover:text-[var(--tasks-late)] disabled:opacity-25"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              aria-expanded={showAdvancedOptions}
              onClick={() => setShowAdvancedOptions((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--tasks-text-secondary)] hover:text-[var(--tasks-text-primary)]"
            >
              <ChevronRight
                className={`h-3.5 w-3.5 transition-transform ${showAdvancedOptions ? "rotate-90" : ""}`}
              />
              <span>Advanced options</span>
            </button>

            {showAdvancedOptions && (
              <div className="space-y-3 rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] p-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="rule-priority-input" className="block text-[11px] font-medium text-[var(--tasks-text-secondary)]">
                      Order (smaller = higher priority)
                    </label>
                    <input
                      id="rule-priority-input"
                      type="number"
                      min={0}
                      max={100000}
                      value={priority}
                      onChange={(e) => setPriority(e.target.value)}
                      className="w-full rounded-md border border-[var(--tasks-divider)] bg-[var(--tasks-card)] px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="inline-flex items-center gap-2 text-xs text-[var(--tasks-text-primary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isEnabled}
                        onChange={(e) => setIsEnabled(e.target.checked)}
                        className="rounded border-[var(--tasks-divider)]"
                      />
                      <span>Rule enabled</span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={applicationPattern}
                    onChange={(e) => setApplicationPattern(e.target.value)}
                    placeholder="Application regex (e.g., ^Code)"
                    className="rounded-md border border-[var(--tasks-divider)] bg-[var(--tasks-card)] px-2.5 py-1.5 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={domainPattern}
                    onChange={(e) => setDomainPattern(e.target.value)}
                    placeholder="Domain regex"
                    className="rounded-md border border-[var(--tasks-divider)] bg-[var(--tasks-card)] px-2.5 py-1.5 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={urlPattern}
                    onChange={(e) => setUrlPattern(e.target.value)}
                    placeholder="URL / path regex"
                    className="rounded-md border border-[var(--tasks-divider)] bg-[var(--tasks-card)] px-2.5 py-1.5 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={titlePattern}
                    onChange={(e) => setTitlePattern(e.target.value)}
                    placeholder="Title regex"
                    className="rounded-md border border-[var(--tasks-divider)] bg-[var(--tasks-card)] px-2.5 py-1.5 text-xs font-mono"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Category + Context */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="rule-modality" className="block text-xs font-medium text-[var(--tasks-text-secondary)]">
                Category
              </label>
              <select
                id="rule-modality"
                value={assignedModality}
                onChange={(e) => {
                  const next = e.target.value;
                  setAssignedModality(next);
                  const allowed = PERMITTED_TYPES_BY_FAMILY[next] ?? [];
                  if (assignedActivityType && !allowed.includes(assignedActivityType)) {
                    setAssignedActivityType("");
                  }
                }}
                className="w-full rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-3 py-2 text-xs"
              >
                <option value="">Keep built-in category</option>
                {USER_ASSIGNABLE_MODALITIES.map((m) => (
                  <option key={m} value={m}>
                    {getModalityMeta(m).label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="rule-context" className="block text-xs font-medium text-[var(--tasks-text-secondary)]">
                Context
              </label>
              <input
                id="rule-context"
                type="text"
                value={assignedContext}
                onChange={(e) => setAssignedContext(e.target.value)}
                placeholder="React Query"
                className="w-full rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-3 py-2 text-xs"
              />
            </div>
          </div>

          {assignedModality && permittedTypes.length > 0 && (
            <div className="space-y-1.5">
              <label htmlFor="rule-activity-type" className="block text-xs font-medium text-[var(--tasks-text-secondary)]">
                Activity type (optional)
              </label>
              <select
                id="rule-activity-type"
                value={assignedActivityType}
                onChange={(e) => setAssignedActivityType(e.target.value)}
                className="w-full rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-3 py-2 text-xs"
              >
                <option value="">Unspecified</option>
                {permittedTypes.map((t) => (
                  <option key={t} value={t}>
                    {ACTIVITY_TYPE_LABELS[t] ?? t}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Live Impact Preview */}
          <div className="rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)]/70 p-3.5 space-y-2">
            <p className="text-xs font-semibold text-[var(--tasks-text-primary)]">Preview</p>
            {previewLoading ? (
              <p className="text-xs text-[var(--tasks-text-secondary)]">Checking recent intervals...</p>
            ) : preview ? (
              <div className="space-y-2">
                <p className="text-xs text-[var(--tasks-text-secondary)]">
                  <strong className="font-semibold text-[var(--tasks-text-primary)]">
                    {preview.matchedCount}
                  </strong>{" "}
                  intervals match ·{" "}
                  <strong className="font-semibold text-[var(--tasks-text-primary)]">
                    {preview.changedCount}
                  </strong>{" "}
                  would change label
                </p>
                {preview.samples.length > 0 && (
                  <div className="divide-y divide-[var(--tasks-divider)]/60 pt-1 text-[11px]">
                    {preview.samples.slice(0, 4).map((s) => (
                      <div key={s.id} className="py-1.5 flex items-center justify-between gap-2">
                        <span className="truncate text-[var(--tasks-text-primary)]">
                          {s.domain || s.application}
                          {s.title ? ` · ${s.title}` : ""}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-[var(--tasks-text-secondary)]">
                          {s.priorLabel} &rarr;{" "}
                          <strong className="text-[var(--tasks-text-primary)]">{s.proposedLabel}</strong>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-[var(--tasks-text-secondary)]">
                Enter a domain, URL, application, or title condition to preview matching intervals.
              </p>
            )}
            {previewError && <p className="text-[11px] text-red-400">{previewError}</p>}
          </div>

          <p className="text-[11px] text-[var(--tasks-text-secondary)]">
            Applies to new activity and the last 14 days.
          </p>
        </form>

        {/* Footer */}
        <footer className="flex items-center justify-end gap-3 px-6 py-4 border-t border-[var(--tasks-divider)] bg-[var(--tasks-card)]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--tasks-divider)] px-4 py-2 text-xs font-medium text-[var(--tasks-text-secondary)] hover:text-[var(--tasks-text-primary)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="create-edit-rule-form"
            disabled={isSubmitting}
            className="rounded-lg bg-[var(--tasks-button-bg)] px-4 py-2 text-xs font-semibold text-[var(--tasks-button-text)] hover:opacity-95 disabled:opacity-50"
          >
            {isSubmitting ? "Saving..." : isEdit ? "Save changes" : "Save rule"}
          </button>
        </footer>
      </div>
    </div>
  );
}
