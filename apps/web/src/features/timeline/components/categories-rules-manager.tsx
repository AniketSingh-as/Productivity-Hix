"use client";

import React, { useMemo, useState } from "react";
import type { UserActivityRule } from "@features/settings/types";
import { useActivityOverrides, useActivityRules } from "@features/settings/api/queries";
import {
  useDeleteActivityOverride,
  useDeleteActivityRule,
  useUpdateActivityRule,
} from "@features/settings/api/mutations";
import {
  ArrowLeft,
  ChevronRight,
  MoreHorizontal,
  Plus,
  Search,
} from "lucide-react";
import {
  useSystemCatalog,
  useToggleCatalogRuleException,
} from "../api/queries";
import {
  RULE_TESTER_EXAMPLES,
  evaluateRuleExplorerCase,
  type RuleTesterObservation,
} from "../lib/rule-tester";
import { CreateRuleModal } from "./create-rule-modal";
import type { RuleDraftFromBlock } from "./timeline-drawer";
import {
  ACTIVITY_TYPE_LABELS,
  MODALITY_ORDER,
  formatClockTime,
  getModalityMeta,
} from "./timeline-theme";

interface CategoriesRulesManagerProps {
  onRuleChanged?: () => void;
  externalCreateOpen?: boolean;
  externalDraft?: RuleDraftFromBlock | null;
  onCloseExternalCreate?: () => void;
}

const STARTER_EXAMPLES: Array<{ label: string; draft: RuleDraftFromBlock }> = [
  {
    label: "Editor projects",
    draft: {
      name: "VS Code repository work",
      conditions: [
        { field: "application", operator: "equals", value: "Code" },
        { field: "title", operator: "contains", value: "ProductiveHix" },
      ],
      assignedModality: "development",
      assignedActivityType: "coding",
      assignedContext: "ProductiveHix",
    },
  },
  {
    label: "Course videos",
    draft: {
      name: "Technical course lectures",
      conditions: [
        { field: "domain", operator: "equals", value: "youtube.com" },
        { field: "title", operator: "contains", value: "tutorial" },
      ],
      assignedModality: "reading_research",
      assignedActivityType: "tutorial",
      assignedContext: "Course video",
    },
  },
  {
    label: "ChatGPT research",
    draft: {
      name: "ChatGPT coding & research",
      conditions: [{ field: "domain", operator: "equals", value: "chatgpt.com" }],
      assignedModality: "reading_research",
      assignedActivityType: "research",
      assignedContext: "ChatGPT",
    },
  },
  {
    label: "Team meetings",
    draft: {
      name: "Team standups & calls",
      conditions: [{ field: "domain", operator: "equals", value: "meet.google.com" }],
      assignedModality: "communication",
      assignedActivityType: "meeting",
      assignedContext: "Team meeting",
    },
  },
];

function summarizeRuleConditions(rule: UserActivityRule): string {
  if (Array.isArray(rule.conditionJson) && rule.conditionJson.length > 0) {
    return rule.conditionJson
      .map((c) => {
        const fieldLabel =
          c.field === "domain"
            ? "Domain"
            : c.field === "url"
              ? "URL"
              : c.field === "path"
                ? "Path"
                : c.field === "application"
                  ? "App"
                  : "Title";
        const opLabel =
          c.operator === "equals"
            ? "is"
            : c.operator === "startsWith"
              ? "starts with"
              : c.operator === "regex"
                ? "matches"
                : "contains";
        return `${fieldLabel} ${opLabel} ${c.value}`;
      })
      .join(" and ");
  }

  const parts: string[] = [];
  if (rule.domainPattern) parts.push(`Domain matches ${rule.domainPattern}`);
  if (rule.applicationPattern) parts.push(`App matches ${rule.applicationPattern}`);
  if (rule.urlPattern) parts.push(`URL matches ${rule.urlPattern}`);
  if (rule.titlePattern) parts.push(`Title matches ${rule.titlePattern}`);
  return parts.join(" and ") || "Custom pattern";
}

export function CategoriesRulesManager({
  onRuleChanged,
  externalCreateOpen = false,
  externalDraft = null,
  onCloseExternalCreate,
}: CategoriesRulesManagerProps) {
  const [subView, setSubView] = useState<"overview" | "catalog" | "corrections">("overview");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogFamily, setCatalogFamily] = useState<string>("all");
  const [catalogSource, setCatalogSource] = useState<"all" | "host" | "app">("all");
  const [expandedCatalogId, setExpandedCatalogId] = useState<string | null>(null);

  // Rule Tester state ("Which rule would apply?")
  const [exampleIdx, setExampleIdx] = useState<number>(2);
  const [testerObs, setTesterObs] = useState<RuleTesterObservation>(
    () => RULE_TESTER_EXAMPLES[2]!.obs,
  );

  // Modal + Overflow menu state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<UserActivityRule | null>(null);
  const [duplicateMode, setDuplicateMode] = useState(false);
  const [modalDraft, setModalDraft] = useState<RuleDraftFromBlock | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const rulesQuery = useActivityRules();
  const overridesQuery = useActivityOverrides();
  const updateRule = useUpdateActivityRule();
  const deleteRule = useDeleteActivityRule();
  const deleteOverride = useDeleteActivityOverride();
  const catalogQuery = useSystemCatalog(catalogSearch, catalogFamily);
  const toggleCatalog = useToggleCatalogRuleException();

  const personalRules = useMemo(() => {
    const raw = rulesQuery.data?.rules ?? [];
    return [...raw].sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));
  }, [rulesQuery.data?.rules]);

  const manualCorrections = useMemo(
    () => (overridesQuery.data?.overrides ?? []).filter((ov) => !ov.associatedTaskId),
    [overridesQuery.data?.overrides],
  );

  const fullCatalogEntries = useMemo(
    () => catalogQuery.data?.entries ?? [],
    [catalogQuery.data?.entries],
  );

  const filteredCatalogEntries = useMemo(() => {
    return fullCatalogEntries.filter((entry) => {
      if (catalogSource !== "all" && entry.field !== catalogSource) return false;
      return true;
    });
  }, [fullCatalogEntries, catalogSource]);

  const uniqueCatalogIdentifiers = useMemo(() => {
    const set = new Set<string>();
    for (const r of filteredCatalogEntries) set.add(`${r.field}:${r.value}`);
    return set.size;
  }, [filteredCatalogEntries]);

  const testerResult = useMemo(
    () =>
      evaluateRuleExplorerCase({
        observation: testerObs,
        personalRules,
        catalogEntries: fullCatalogEntries,
      }),
    [testerObs, personalRules, fullCatalogEntries],
  );

  const handleBumpPriority = async (rule: UserActivityRule, delta: number) => {
    setActionError(null);
    setMenuOpenId(null);
    const nextPriority = Math.max(0, Math.min(100000, rule.priority + delta));
    try {
      await updateRule.mutateAsync({ id: rule.id, data: { priority: nextPriority } });
      onRuleChanged?.();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to update priority");
    }
  };

  const handleToggleEnabled = async (rule: UserActivityRule) => {
    setActionError(null);
    try {
      await updateRule.mutateAsync({ id: rule.id, data: { isEnabled: !rule.isEnabled } });
      onRuleChanged?.();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to toggle rule");
    }
  };

  const handleDelete = async (rule: UserActivityRule) => {
    setActionError(null);
    setMenuOpenId(null);
    try {
      await deleteRule.mutateAsync(rule.id);
      onRuleChanged?.();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to delete rule");
    }
  };

  const handleCatalogToggle = async (catalogRuleId: string, currentlyDisabled: boolean) => {
    setActionError(null);
    try {
      await toggleCatalog.mutateAsync({ catalogRuleId, disabled: !currentlyDisabled });
      onRuleChanged?.();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to update catalog exception");
    }
  };

  const effectiveModalOpen = modalOpen || externalCreateOpen;
  const effectiveDraft = modalOpen ? modalDraft : externalDraft;

  const closeModal = () => {
    setModalOpen(false);
    setEditingRule(null);
    setDuplicateMode(false);
    setModalDraft(null);
    onCloseExternalCreate?.();
  };

  return (
    <div className="space-y-8">
      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-400"
        >
          {actionError}
        </div>
      )}

      {/* MAIN OVERVIEW (Matches Rules-dark/light.png) */}
      {subView === "overview" && (
        <>
          {/* Your rules Table */}
          <section aria-label="Your rules" className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--tasks-text-primary)]">Your rules</h2>
              {personalRules.length > 0 && (
                <span className="text-xs text-[var(--tasks-text-secondary)]">
                  Checked top-to-bottom ahead of built-in categories
                </span>
              )}
            </div>

            {rulesQuery.isLoading ? (
              <div className="py-8 text-xs text-[var(--tasks-text-secondary)]">
                Loading your rules...
              </div>
            ) : personalRules.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--tasks-divider)] px-6 py-10 text-center space-y-2">
                <p className="text-sm font-medium text-[var(--tasks-text-primary)]">
                  No custom rules yet
                </p>
                <p className="text-xs text-[var(--tasks-text-secondary)]">
                  Start from an example below or click <strong>+ New rule</strong> to classify specific tools, repos, or URLs.
                </p>
              </div>
            ) : (
              <div className="border-t border-[var(--tasks-divider)]">
                {/* Desktop Column Header */}
                <div className="hidden sm:grid grid-cols-[56px_minmax(0,1fr)_180px_140px_72px_36px] gap-4 py-2.5 text-xs font-medium text-[var(--tasks-text-secondary)] border-b border-[var(--tasks-divider)]">
                  <span>Order</span>
                  <span>Rule</span>
                  <span>Category</span>
                  <span>Context</span>
                  <span>Enabled</span>
                  <span className="sr-only">Actions</span>
                </div>

                <div className="divide-y divide-[var(--tasks-divider)]">
                  {personalRules.map((rule, idx) => {
                    const modMeta = rule.assignedModality
                      ? getModalityMeta(rule.assignedModality)
                      : null;
                    const menuOpen = menuOpenId === rule.id;

                    return (
                      <div
                        key={rule.id}
                        className={`relative grid grid-cols-1 sm:grid-cols-[56px_minmax(0,1fr)_180px_140px_72px_36px] gap-2 sm:gap-4 items-center py-3.5 text-xs ${
                          rule.isEnabled ? "" : "opacity-60"
                        }`}
                      >
                        <span className="hidden sm:inline font-mono tabular-nums text-[var(--tasks-text-secondary)]">
                          {idx + 1}
                        </span>

                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-[var(--tasks-text-primary)] truncate">
                            {rule.name}
                          </p>
                          <p className="mt-0.5 text-xs text-[var(--tasks-text-secondary)] truncate">
                            {summarizeRuleConditions(rule)}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 min-w-0">
                          {modMeta ? (
                            <>
                              <span
                                className="inline-block h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: modMeta.colorVar }}
                                aria-hidden="true"
                              />
                              <span className="truncate text-[var(--tasks-text-primary)]">
                                {modMeta.label}
                              </span>
                            </>
                          ) : (
                            <span className="text-[var(--tasks-text-secondary)]">—</span>
                          )}
                        </div>

                        <div className="truncate text-[var(--tasks-text-secondary)]">
                          {rule.assignedContext || "—"}
                        </div>

                        <div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={rule.isEnabled}
                            aria-label={`Toggle ${rule.name}`}
                            onClick={() => handleToggleEnabled(rule)}
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tasks-accent)] ${
                              rule.isEnabled
                                ? "bg-[var(--tasks-button-bg)]"
                                : "bg-[var(--tasks-divider)]"
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                rule.isEnabled ? "translate-x-4.5" : "translate-x-1"
                              }`}
                            />
                          </button>
                        </div>

                        <div className="relative flex justify-end">
                          <button
                            type="button"
                            aria-label={`Actions for ${rule.name}`}
                            aria-expanded={menuOpen}
                            onClick={() => setMenuOpenId(menuOpen ? null : rule.id)}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--tasks-text-secondary)] hover:bg-[var(--tasks-sidebar)] hover:text-[var(--tasks-text-primary)]"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </button>

                          {menuOpen && (
                            <div className="absolute right-0 top-8 z-30 w-40 rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-card)] py-1 shadow-xl text-xs">
                              <button
                                type="button"
                                onClick={() => {
                                  setMenuOpenId(null);
                                  setEditingRule(rule);
                                  setDuplicateMode(false);
                                  setModalDraft(null);
                                  setModalOpen(true);
                                }}
                                className="w-full px-3 py-1.5 text-left hover:bg-[var(--tasks-canvas)]"
                              >
                                Edit rule
                              </button>
                              <button
                                type="button"
                                onClick={() => handleBumpPriority(rule, -10)}
                                className="w-full px-3 py-1.5 text-left hover:bg-[var(--tasks-canvas)]"
                              >
                                Move priority up
                              </button>
                              <button
                                type="button"
                                onClick={() => handleBumpPriority(rule, 10)}
                                className="w-full px-3 py-1.5 text-left hover:bg-[var(--tasks-canvas)]"
                              >
                                Move priority down
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setMenuOpenId(null);
                                  setEditingRule(rule);
                                  setDuplicateMode(true);
                                  setModalDraft(null);
                                  setModalOpen(true);
                                }}
                                className="w-full px-3 py-1.5 text-left hover:bg-[var(--tasks-canvas)]"
                              >
                                Duplicate
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(rule)}
                                className="w-full px-3 py-1.5 text-left text-[var(--tasks-late)] hover:bg-[var(--tasks-canvas)]"
                              >
                                Delete rule
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* Start from an example */}
          <section className="space-y-3 border-t border-[var(--tasks-divider)] pt-6">
            <h3 className="text-xs font-medium text-[var(--tasks-text-secondary)]">
              Start from an example
            </h3>
            <div className="flex flex-wrap items-center gap-2.5">
              {STARTER_EXAMPLES.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  onClick={() => {
                    setEditingRule(null);
                    setDuplicateMode(false);
                    setModalDraft(ex.draft);
                    setModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-card)] px-3.5 py-2 text-xs font-medium text-[var(--tasks-text-primary)] hover:border-[var(--tasks-accent)] transition-colors"
                >
                  <Plus className="h-3.5 w-3.5 text-[var(--tasks-text-secondary)]" />
                  <span>{ex.label}</span>
                </button>
              ))}
            </div>
          </section>

          {/* Bottom Navigation Links: Categories (10 built in) & Individual corrections */}
          <div className="divide-y divide-[var(--tasks-divider)] border-y border-[var(--tasks-divider)]">
            <button
              type="button"
              onClick={() => setSubView("catalog")}
              className="w-full flex items-center justify-between py-4 text-left hover:bg-[var(--tasks-sidebar)]/40 transition-colors px-1"
            >
              <span className="text-sm font-semibold text-[var(--tasks-text-primary)]">
                Categories &amp; built-in catalog
              </span>
              <span className="inline-flex items-center gap-2 text-xs text-[var(--tasks-text-secondary)]">
                <span>10 built in · {catalogQuery.data?.totalCount ?? 440} rules</span>
                <ChevronRight className="h-4 w-4" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => setSubView("corrections")}
              className="w-full flex items-center justify-between py-4 text-left hover:bg-[var(--tasks-sidebar)]/40 transition-colors px-1"
            >
              <span className="text-sm font-semibold text-[var(--tasks-text-primary)]">
                Individual corrections
              </span>
              <span className="inline-flex items-center gap-2 text-xs text-[var(--tasks-text-secondary)]">
                <span>
                  {manualCorrections.length > 0
                    ? `${manualCorrections.length} saved`
                    : "None yet"}
                </span>
                <ChevronRight className="h-4 w-4" />
              </span>
            </button>
          </div>
        </>
      )}

      {/* SUBVIEW 1: BUILT-IN CATEGORIES, INTERACTIVE RULE TESTER & 423-RULE EXPLORER */}
      {subView === "catalog" && (
        <div className="space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setSubView("overview")}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--tasks-accent)] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Your rules</span>
            </button>
            <span className="text-xs text-[var(--tasks-text-secondary)]">
              Built-in catalog v{catalogQuery.data?.version ?? "0.3.0"}
            </span>
          </div>

          {/* 10 Built-in Categories Overview */}
          <section aria-label="10 built-in categories" className="space-y-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--tasks-text-primary)]">
                10 built-in categories
              </h2>
              <p className="text-xs text-[var(--tasks-text-secondary)]">
                Canonical taxonomy separating primary activity category from project context.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {MODALITY_ORDER.map((id) => {
                const meta = getModalityMeta(id);
                const taxDesc = catalogQuery.data?.taxonomy?.find((t) => t.id === id)?.description;
                return (
                  <div
                    key={id}
                    className="rounded-xl border border-[var(--tasks-divider)] bg-[var(--tasks-card)] p-3 space-y-1.5"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-block h-2.5 w-2.5 rounded-full shrink-0 ${
                          meta.isUnknown ? "border border-dashed bg-transparent" : ""
                        }`}
                        style={
                          meta.isUnknown
                            ? { borderColor: meta.colorVar }
                            : { backgroundColor: meta.colorVar }
                        }
                        aria-hidden="true"
                      />
                      <span className="text-xs font-semibold truncate">{meta.label}</span>
                    </div>
                    {taxDesc && (
                      <p className="text-[11px] leading-snug text-[var(--tasks-text-secondary)] line-clamp-2">
                        {taxDesc}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Classification Kit Section 1: "Which rule would apply?" Interactive Rule Tester */}
          <section aria-label="Which rule would apply" className="space-y-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--tasks-text-primary)]">
                Which rule would apply?
              </h2>
              <p className="text-xs text-[var(--tasks-text-secondary)]">
                Test any window, app, or URL against your personal rules and the {catalogQuery.data?.totalCount ?? 440} built-in defaults.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Test an observation */}
              <div className="rounded-xl border border-[var(--tasks-divider)] bg-[var(--tasks-card)] p-5 space-y-3.5">
                <h3 className="text-sm font-semibold text-[var(--tasks-text-primary)]">
                  Test an observation
                </h3>

                <div className="space-y-1">
                  <label htmlFor="rule-tester-example" className="block text-xs text-[var(--tasks-text-secondary)]">
                    Example
                  </label>
                  <select
                    id="rule-tester-example"
                    value={exampleIdx}
                    onChange={(e) => {
                      const nextIdx = Number.parseInt(e.target.value, 10);
                      setExampleIdx(nextIdx);
                      const chosen = RULE_TESTER_EXAMPLES[nextIdx];
                      if (chosen) setTesterObs(chosen.obs);
                    }}
                    className="w-full rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-3 py-2 text-xs"
                  >
                    {RULE_TESTER_EXAMPLES.map((ex, idx) => (
                      <option key={ex.label} value={idx}>
                        {ex.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label htmlFor="rule-tester-app" className="block text-xs text-[var(--tasks-text-secondary)]">
                      Application
                    </label>
                    <input
                      id="rule-tester-app"
                      type="text"
                      value={testerObs.application}
                      onChange={(e) => {
                        setExampleIdx(-1);
                        setTesterObs((prev) => ({ ...prev, application: e.target.value }));
                      }}
                      className="w-full rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="rule-tester-url" className="block text-xs text-[var(--tasks-text-secondary)]">
                      Website or URL
                    </label>
                    <input
                      id="rule-tester-url"
                      type="text"
                      value={testerObs.url}
                      placeholder="Optional"
                      onChange={(e) => {
                        setExampleIdx(-1);
                        setTesterObs((prev) => ({ ...prev, url: e.target.value }));
                      }}
                      className="w-full rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label htmlFor="rule-tester-title" className="block text-xs text-[var(--tasks-text-secondary)]">
                    Window or page title
                  </label>
                  <input
                    id="rule-tester-title"
                    type="text"
                    value={testerObs.title}
                    placeholder="Optional"
                    onChange={(e) => {
                      setExampleIdx(-1);
                      setTesterObs((prev) => ({ ...prev, title: e.target.value }));
                    }}
                    className="w-full rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-canvas)] px-3 py-2 text-xs"
                  />
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-[var(--tasks-text-secondary)] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={testerObs.isAfk}
                    onChange={(e) => {
                      setExampleIdx(-1);
                      setTesterObs((prev) => ({ ...prev, isAfk: e.target.checked }));
                    }}
                    className="rounded border-[var(--tasks-divider)]"
                  />
                  <span>Confirmed away on this device</span>
                </label>
              </div>

              {/* Proposed label */}
              <div
                aria-live="polite"
                className="rounded-xl border border-[var(--tasks-divider)] bg-[var(--tasks-card)] p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2.5">
                  <h3 className="text-sm font-semibold text-[var(--tasks-text-primary)]">
                    Proposed label
                  </h3>
                  <div className="flex items-center gap-2.5 pt-1">
                    <span
                      className="inline-block h-3 w-3 rounded-full shrink-0"
                      style={{ backgroundColor: getModalityMeta(testerResult.family).colorVar }}
                      aria-hidden="true"
                    />
                    <span className="text-xl font-semibold tracking-tight text-[var(--tasks-accent)]">
                      {[testerResult.familyLabel, testerResult.context].filter(Boolean).join(" · ")}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--tasks-text-secondary)]">
                    {testerResult.group} /{" "}
                    {testerResult.type === "unknown"
                      ? "Specific activity undetermined"
                      : ACTIVITY_TYPE_LABELS[testerResult.type] ?? testerResult.type}
                  </p>
                  <p className="font-mono text-xs text-[var(--tasks-text-primary)]">
                    Selected rule · {testerResult.selectedRuleId}
                  </p>
                  <p className="text-xs text-[var(--tasks-text-secondary)]">{testerResult.proofText}</p>
                </div>

                <p className="text-[11px] text-[var(--tasks-text-secondary)] border-t border-[var(--tasks-divider)] pt-3">
                  A website or file match identifies context. Playback, human attention and task
                  completion require separate evidence.
                </p>
              </div>
            </div>
          </section>

          {/* Classification Kit Section 2: Proposed Default Library (423 patterns) */}
          <section aria-label="Built-in default library" className="space-y-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--tasks-text-primary)]">
                Built-in default library
              </h2>
              <p className="text-xs text-[var(--tasks-text-secondary)]">
                Select a row to inspect exact conditions, customize it as your own rule, or disable it for your account. Away comes from device evidence.
              </p>
            </div>

            {/* Family Filter Chips */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                aria-pressed={catalogFamily === "all"}
                onClick={() => setCatalogFamily("all")}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  catalogFamily === "all"
                    ? "border-[var(--tasks-accent)] bg-[var(--tasks-selected)] text-[var(--tasks-accent)]"
                    : "border-[var(--tasks-divider)] bg-[var(--tasks-card)] text-[var(--tasks-text-secondary)] hover:text-[var(--tasks-text-primary)]"
                }`}
              >
                All
              </button>
              {MODALITY_ORDER.filter((m) => m !== "idle_away").map((m) => {
                const meta = getModalityMeta(m);
                const active = catalogFamily === m;
                return (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCatalogFamily(m)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? "border-[var(--tasks-accent)] bg-[var(--tasks-selected)] text-[var(--tasks-accent)]"
                        : "border-[var(--tasks-divider)] bg-[var(--tasks-card)] text-[var(--tasks-text-secondary)] hover:text-[var(--tasks-text-primary)]"
                    }`}
                  >
                    {meta.shortLabel}
                  </button>
                );
              })}
            </div>

            {/* Search + Source Toolbar */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-[var(--tasks-text-secondary)]" />
                <input
                  type="search"
                  aria-label="Search built-in rules"
                  value={catalogSearch}
                  onChange={(e) => setCatalogSearch(e.target.value)}
                  placeholder="Search host, app, group or context"
                  className="w-full rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-card)] pl-8 pr-3 py-2 text-xs placeholder:text-[var(--tasks-text-secondary)]/60 focus:border-[var(--tasks-accent)] focus:outline-none"
                />
              </div>
              <select
                aria-label="Source filter"
                value={catalogSource}
                onChange={(e) => setCatalogSource(e.target.value as "all" | "host" | "app")}
                className="rounded-lg border border-[var(--tasks-divider)] bg-[var(--tasks-card)] px-3 py-2 text-xs"
              >
                <option value="all">All sources</option>
                <option value="host">Websites</option>
                <option value="app">Applications</option>
              </select>
            </div>

            <p className="text-xs text-[var(--tasks-text-secondary)]">
              {filteredCatalogEntries.length} patterns · {uniqueCatalogIdentifiers} identifiers
            </p>

            {catalogQuery.isLoading ? (
              <div className="py-8 text-xs text-[var(--tasks-text-secondary)]">
                Loading built-in rule library...
              </div>
            ) : (
              <div className="divide-y divide-[var(--tasks-divider)] border-y border-[var(--tasks-divider)]">
                {filteredCatalogEntries.slice(0, 120).map((entry) => {
                  const modMeta = getModalityMeta(entry.family);
                  const expanded = expandedCatalogId === entry.id;

                  return (
                    <div
                      key={entry.id}
                      className={entry.disabled ? "opacity-55" : ""}
                    >
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() => setExpandedCatalogId(expanded ? null : entry.id)}
                        className="w-full grid grid-cols-2 sm:grid-cols-4 gap-2 px-2 py-3 text-left text-xs items-center hover:bg-[var(--tasks-selected)]/35 transition-colors"
                      >
                        <span className="font-medium text-[var(--tasks-text-primary)] truncate">
                          {entry.value}
                        </span>
                        <span className="text-[var(--tasks-text-secondary)] truncate">
                          {entry.group}
                        </span>
                        <span className="inline-flex items-center gap-1.5 truncate text-[var(--tasks-text-primary)]">
                          <span
                            className="inline-block h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: modMeta.colorVar }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{modMeta.shortLabel}</span>
                        </span>
                        <span className="flex items-center justify-end gap-1.5 text-[var(--tasks-accent)] truncate">
                          <span className="truncate">{entry.context || "Conditions"}</span>
                          <ChevronRight
                            className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                              expanded ? "rotate-90" : ""
                            }`}
                          />
                        </span>
                      </button>

                      {expanded && (
                        <div className="px-3 pb-3.5 pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--tasks-card)]/60 text-xs">
                          <p className="font-mono text-[11px] text-[var(--tasks-text-secondary)] break-all">
                            {[
                              `Order ${entry.order}`,
                              entry.field === "app"
                                ? "Exact process name without .exe"
                                : "Exact host ignoring www",
                              entry.path ? `Path matches ${entry.path}` : null,
                              entry.title ? `Title matches ${entry.title}` : null,
                              `Type ${entry.type}`,
                              `ID ${entry.id}`,
                            ]
                              .filter(Boolean)
                              .join("   ·   ")}
                          </p>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRule(null);
                                setDuplicateMode(false);
                                setModalDraft({
                                  name: `Override ${entry.value}`,
                                  conditions: [
                                    {
                                      field: entry.field === "host" ? "domain" : "application",
                                      operator: "equals",
                                      value: entry.value,
                                    },
                                  ],
                                  assignedModality: entry.family,
                                  assignedActivityType: entry.type !== "unknown" ? entry.type : null,
                                  assignedContext: entry.context,
                                });
                                setModalOpen(true);
                              }}
                              className="rounded-md border border-[var(--tasks-divider)] px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--tasks-canvas)]"
                            >
                              Customize
                            </button>
                            <button
                              type="button"
                              disabled={toggleCatalog.isPending}
                              onClick={() => handleCatalogToggle(entry.id, entry.disabled)}
                              className={`rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                                entry.disabled
                                  ? "border-[var(--tasks-accent)] text-[var(--tasks-accent)]"
                                  : "border-[var(--tasks-divider)] text-[var(--tasks-text-secondary)] hover:text-[var(--tasks-text-primary)]"
                              }`}
                            >
                              {entry.disabled ? "Re-enable" : "Disable"}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                {filteredCatalogEntries.length > 120 && (
                  <div className="py-3 text-center text-[11px] text-[var(--tasks-text-secondary)]">
                    Showing first 120 of {filteredCatalogEntries.length} matching patterns — use
                    search or category chips above to narrow further.
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* SUBVIEW 2: INDIVIDUAL CORRECTIONS */}
      {subView === "corrections" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setSubView("overview")}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--tasks-accent)] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to Your rules</span>
            </button>
            <span className="text-xs text-[var(--tasks-text-secondary)]">
              One-off interval corrections
            </span>
          </div>

          {manualCorrections.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--tasks-divider)] px-6 py-12 text-center space-y-1.5">
              <p className="text-sm font-medium text-[var(--tasks-text-primary)]">
                No individual interval corrections yet
              </p>
              <p className="text-xs text-[var(--tasks-text-secondary)]">
                When you correct a single interval from Activity details without creating a global rule, it appears here so you can revert it anytime.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--tasks-divider)] border-y border-[var(--tasks-divider)]">
              {manualCorrections.map((ov) => (
                <div
                  key={ov.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-medium text-[var(--tasks-text-primary)]">
                      {ov.targetApplication} · {ov.targetClaimType}:{" "}
                      <span className="text-[var(--tasks-accent)]">{ov.overriddenValue}</span>
                    </p>
                    <p className="font-mono text-[11px] text-[var(--tasks-text-secondary)]">
                      {formatClockTime(ov.targetTimeWindowStart)}–
                      {formatClockTime(ov.targetTimeWindowEnd)}
                      {ov.reason ? ` · ${ov.reason}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={deleteOverride.isPending}
                    onClick={() => deleteOverride.mutate(ov.id)}
                    className="self-start sm:self-center rounded-md border border-[var(--tasks-divider)] px-2.5 py-1 text-[11px] font-medium text-[var(--tasks-late)] hover:bg-[var(--tasks-card)] disabled:opacity-50"
                  >
                    Revert
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <CreateRuleModal
        open={effectiveModalOpen}
        onClose={closeModal}
        onSuccess={() => onRuleChanged?.()}
        editingRule={modalOpen ? editingRule : null}
        duplicateMode={modalOpen ? duplicateMode : false}
        initialDraft={effectiveDraft}
      />
    </div>
  );
}
