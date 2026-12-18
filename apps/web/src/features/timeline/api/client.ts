import { apiFetch } from "@shared/api/client";
import type {
  AtomicOverrideCorrectionInput,
  AttributionTaskLinkCreateInput,
  AttributionTaskLinkDeleteInput,
  GapExplanationCreateInput,
  RulePreviewRequestInput,
} from "@repo/validation";
import type { ActivitySummary, TimelineResponse } from "../types";

export interface SystemCatalogRuleDTO {
  id: string;
  order: number;
  field: "host" | "app";
  value: string;
  path: string | null;
  title: string | null;
  family: string;
  group: string;
  type: string;
  context: string | null;
  disabled: boolean;
}

export interface SystemCatalogTaxonomyDTO {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  permittedTypes: string[];
  colorDark: string;
  colorLight: string;
  subtleBgDark: string;
  subtleBgLight: string;
  sensorManaged?: boolean;
}

export interface SystemCatalogResponse {
  version: string;
  totalCount: number;
  entries: SystemCatalogRuleDTO[];
  taxonomy: SystemCatalogTaxonomyDTO[];
  permittedTypesByFamily: Record<string, string[]>;
}

export interface RulePreviewSampleDTO {
  id: string;
  startTime: string;
  application: string;
  title: string;
  domain: string | null;
  priorLabel: string;
  proposedLabel: string;
  competingRuleName: string | null;
  changed: boolean;
}

export interface RulePreviewResponse {
  matchedCount: number;
  changedCount: number;
  samples: RulePreviewSampleDTO[];
}

export function getActivitySummary(timezone?: string) {
  const tz =
    timezone ??
    (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined);
  const qs = tz ? `?timezone=${encodeURIComponent(tz)}` : "";
  return apiFetch<ActivitySummary>(`/api/activity/summary${qs}`);
}

export function syncActivity() {
  return apiFetch<{ imported: number }>("/api/activity/sync", { method: "POST" });
}

export function getTimeline(date?: string, timezone?: string, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (date) params.set("date", date);
  if (timezone) params.set("timezone", timezone);
  const qs = params.toString();
  return apiFetch<TimelineResponse>(`/api/activity/timeline${qs ? `?${qs}` : ""}`, { signal });
}

export function getSystemCatalog(params?: { search?: string; family?: string }, signal?: AbortSignal) {
  const qs = new URLSearchParams();
  if (params?.search) qs.set("search", params.search);
  if (params?.family && params.family !== "all") qs.set("family", params.family);
  const str = qs.toString();
  return apiFetch<SystemCatalogResponse>(`/api/activity-rules/catalog${str ? `?${str}` : ""}`, {
    signal,
  });
}

export function updateCatalogRuleException(catalogRuleId: string, disabled: boolean) {
  return apiFetch<{ systemRuleId: string; disabled: boolean }>(
    `/api/activity-rules/catalog/${encodeURIComponent(catalogRuleId)}/exception`,
    {
      method: "PUT",
      body: JSON.stringify({ disabled }),
    },
  );
}

export function previewActivityRule(input: RulePreviewRequestInput) {
  return apiFetch<RulePreviewResponse>("/api/activity-rules/rules/preview", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function createAtomicOverrideCorrection(input: AtomicOverrideCorrectionInput) {
  return apiFetch<{ overrides: Array<Record<string, unknown>> }>(
    "/api/activity-rules/overrides/atomic",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function linkBlockToTask(input: AttributionTaskLinkCreateInput) {
  return apiFetch<{ taskLink: Record<string, unknown>; taskTitle: string }>(
    "/api/attribution-corrections/task-link",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function unlinkBlockFromTask(input: AttributionTaskLinkDeleteInput) {
  return apiFetch<{ deleted: boolean; count: number }>(
    "/api/attribution-corrections/task-link",
    {
      method: "DELETE",
      body: JSON.stringify(input),
    },
  );
}

export function explainTimelineGap(input: GapExplanationCreateInput) {
  return apiFetch<{ gap: Record<string, unknown>; explanation: Record<string, unknown> }>(
    "/api/attribution-corrections/gaps/explain",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}
