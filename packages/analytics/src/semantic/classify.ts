import type { ActivityModality, ClaimProvenance, ContextRelevance } from "@repo/types";
import { SYSTEM_CATALOG, type SystemCatalogEntry } from "./catalog-data";
import {
  ACTIVITY_FAMILY_DEFINITIONS,
  isActivityTypePermittedForFamily,
  type SemanticActivityType,
} from "./taxonomy";

export type { SemanticActivityType };

export interface ClassificationRuleRow {
  id: string;
  name: string;
  priority: number;
  isEnabled: boolean;
  applicationPattern: string | null;
  domainPattern: string | null;
  titlePattern: string | null;
  urlPattern: string | null;
  assignedModality: ActivityModality | null;
  assignedActivityType?: SemanticActivityType | null;
  assignedContext: string | null;
  defaultRelevance: ContextRelevance | null;
}

export interface ClassificationOverrideRecord {
  id: string;
  targetTimeWindowStart: number;
  targetTimeWindowEnd: number;
  targetApplication: string;
  targetClaimFamily: string;
  targetClaimType: string;
  overriddenValue: string;
}

export interface ObservationFeatures {
  application: string;
  title: string;
  domain?: string | null;
  url?: string | null;
  isAfk?: boolean;
  source?: string;
}

export interface ClassificationEvidence {
  kind: string;
  reference: string;
}

export interface RuleDecisionRecord {
  ruleId: string;
  ruleName: string;
  priority: number;
  specificity: number;
  outcome:
    | "won_modality"
    | "won_activity_type"
    | "won_context"
    | "won_relevance"
    | "lost_lower_precedence"
    | "incompatible_type_discarded";
  reason: string;
}

export interface CatalogSuggestion {
  id: string;
  family: ActivityModality;
  type: SemanticActivityType;
  context: string | null;
  group: string;
  matched: string[];
  catalogVersion: string;
}

export interface ClassificationResult {
  modality: ActivityModality;
  activityType: SemanticActivityType;
  confidence: number | null;
  provenance: ClaimProvenance;
  evidence: ClassificationEvidence[];
  context: string | null;
  contextProvenance: ClaimProvenance | null;
  relevance: ContextRelevance | null;
  matchedRuleIds: string[];
  ruleDecisions: RuleDecisionRecord[];
  matchedSystemRuleId: string | null;
  matchedSystemGroup: string | null;
  catalogVersion: string;
}

export interface ClassificationContext {
  rules?: ClassificationRuleRow[];
  overrides?: ClassificationOverrideRecord[];
  disabledSystemRuleIds?: ReadonlySet<string> | readonly string[];
}

interface RuleMatch {
  rule: ClassificationRuleRow;
  specificity: number;
}

interface CompiledCatalogEntry {
  entry: SystemCatalogEntry;
  pathRegex: RegExp | null;
  titleRegex: RegExp | null;
}

interface CompiledCatalogIndex {
  version: string;
  hostMap: Map<string, CompiledCatalogEntry[]>;
  appMap: Map<string, CompiledCatalogEntry[]>;
}

const MAX_REGEX_LENGTH = 500;

export function safeRegex(pattern: string): RegExp | null {
  if (!pattern || pattern.length > MAX_REGEX_LENGTH) return null;
  // Guard against catastrophic nested quantifiers like (a+)+
  if (/(\([^)]*[+*][^)]*\)[+*{])/.test(pattern)) return null;
  try {
    return new RegExp(pattern, "i");
  } catch {
    return null;
  }
}

export function escapeLiteralRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeHostName(raw: string): string {
  return raw.trim().toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
}

export function normalizeAppBasename(application: string): string {
  return (application || "")
    .trim()
    .split(/[\\/]/)
    .pop()!
    .replace(/\.exe$/i, "")
    .toLowerCase();
}

export interface NormalizedTarget {
  host: string;
  path: string;
  sanitizedUrl: string;
  appBasename: string;
  title: string;
  hasUrlOrDomain: boolean;
}

export function normalizeObservationTarget(obs: ObservationFeatures): NormalizedTarget {
  let host = "";
  let path = "";
  let sanitizedUrl = "";

  const rawUrl = obs.url?.trim() || "";
  const rawDomain = obs.domain?.trim() || "";

  if (rawUrl || rawDomain) {
    try {
      const u = new URL(rawUrl || `https://${rawDomain}/`);
      if (u.protocol === "http:" || u.protocol === "https:") {
        const parsedHost = normalizeHostName(u.hostname);
        if (rawDomain && normalizeHostName(rawDomain) !== parsedHost) {
          host = "";
          path = "";
        } else {
          host = parsedHost;
          if (rawUrl) {
            path = u.pathname.slice(0, 1024);
            sanitizedUrl = `${u.protocol}//${u.host}${path}`;
          } else {
            sanitizedUrl = host;
          }
        }
      }
    } catch {
      host = "";
      path = "";
      sanitizedUrl = "";
    }
  }

  return {
    host,
    path,
    sanitizedUrl,
    appBasename: normalizeAppBasename(obs.application),
    title: (obs.title || "").slice(0, 512),
    hasUrlOrDomain: Boolean(rawDomain || rawUrl),
  };
}

function compileCatalogIndex(): CompiledCatalogIndex {
  const hostMap = new Map<string, CompiledCatalogEntry[]>();
  const appMap = new Map<string, CompiledCatalogEntry[]>();

  for (const entry of SYSTEM_CATALOG.entries) {
    const compiled: CompiledCatalogEntry = {
      entry,
      pathRegex: entry.path ? safeRegex(entry.path) : null,
      titleRegex: entry.title ? safeRegex(entry.title) : null,
    };
    const key = entry.value.toLowerCase();
    const targetMap = entry.field === "host" ? hostMap : appMap;
    const bucket = targetMap.get(key);
    if (bucket) bucket.push(compiled);
    else targetMap.set(key, [compiled]);
  }

  return { version: SYSTEM_CATALOG.version, hostMap, appMap };
}

const COMPILED_CATALOG = compileCatalogIndex();

export function getSystemCatalog() {
  return SYSTEM_CATALOG;
}

export function suggestFromCatalog(
  obs: ObservationFeatures,
  disabledSystemRuleIds?: ReadonlySet<string> | readonly string[],
): CatalogSuggestion {
  if (obs.isAfk) {
    return {
      family: "idle_away",
      type: "idle_away",
      context: null,
      group: "Confirmed away",
      id: "sensor.afk",
      matched: [],
      catalogVersion: COMPILED_CATALOG.version,
    };
  }

  const disabledSet =
    disabledSystemRuleIds instanceof Set
      ? disabledSystemRuleIds
      : disabledSystemRuleIds
        ? new Set(disabledSystemRuleIds)
        : null;

  const target = normalizeObservationTarget(obs);
  const candidates: CompiledCatalogEntry[] = [];

  if (target.host) {
    const hostEntries = COMPILED_CATALOG.hostMap.get(target.host);
    if (hostEntries) candidates.push(...hostEntries);
  }
  if (!target.hasUrlOrDomain && target.appBasename) {
    const appEntries = COMPILED_CATALOG.appMap.get(target.appBasename);
    if (appEntries) candidates.push(...appEntries);
  }

  const matched = candidates
    .filter(({ entry, pathRegex, titleRegex }) => {
      if (disabledSet?.has(entry.id)) return false;
      if (entry.path) {
        if (!target.path || !pathRegex || !pathRegex.test(target.path)) return false;
      }
      if (entry.title) {
        if (!titleRegex || !titleRegex.test(target.title)) return false;
      }
      return true;
    })
    .map((c) => c.entry)
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const winner = matched[0];
  if (!winner) {
    return {
      id: "fallback",
      family: "unknown",
      type: "unknown",
      context: null,
      group: "Insufficient evidence",
      matched: [],
      catalogVersion: COMPILED_CATALOG.version,
    };
  }

  return {
    id: winner.id,
    family: winner.family,
    type: winner.type,
    context: winner.context,
    group: winner.group,
    matched: matched.map((m) => m.id),
    catalogVersion: COMPILED_CATALOG.version,
  };
}

function matchPersonalRule(
  rule: ClassificationRuleRow,
  obs: ObservationFeatures,
  target: NormalizedTarget,
): number | null {
  if (!rule.isEnabled) return null;
  let specificity = 0;
  let matched = false;

  if (rule.applicationPattern) {
    const re = safeRegex(rule.applicationPattern);
    if (!re) return null;
    if (!re.test(obs.application ?? "") && !re.test(target.appBasename)) return null;
    specificity += 4;
    matched = true;
  }

  if (rule.domainPattern) {
    const re = safeRegex(rule.domainPattern);
    const domainTarget = target.host || (obs.domain ? normalizeHostName(obs.domain) : "");
    if (!re || !domainTarget || !re.test(domainTarget)) return null;
    specificity += 8;
    matched = true;
  }

  if (rule.urlPattern) {
    const re = safeRegex(rule.urlPattern);
    if (!re) return null;
    const urlPath = target.path;
    const urlSanitized = target.sanitizedUrl;
    if ((!urlPath && !urlSanitized) || (!re.test(urlPath) && !re.test(urlSanitized))) return null;
    specificity += 6;
    matched = true;
  }

  if (rule.titlePattern) {
    const re = safeRegex(rule.titlePattern);
    if (!re || !re.test(obs.title ?? "")) return null;
    specificity += 2;
    matched = true;
  }

  return matched ? specificity : null;
}

function applyPersonalRules(
  obs: ObservationFeatures,
  rules: ClassificationRuleRow[],
): {
  modality: { value: ActivityModality; rule: ClassificationRuleRow } | null;
  activityType: { value: SemanticActivityType; rule: ClassificationRuleRow } | null;
  context: { value: string; rule: ClassificationRuleRow } | null;
  relevance: { value: ContextRelevance; rule: ClassificationRuleRow } | null;
  matched: RuleMatch[];
  decisions: RuleDecisionRecord[];
} {
  const target = normalizeObservationTarget(obs);
  const matches: RuleMatch[] = [];
  for (const rule of rules) {
    const specificity = matchPersonalRule(rule, obs, target);
    if (specificity !== null) matches.push({ rule, specificity });
  }

  matches.sort(
    (a, b) =>
      a.rule.priority - b.rule.priority ||
      b.specificity - a.specificity ||
      a.rule.id.localeCompare(b.rule.id),
  );

  let modality: { value: ActivityModality; rule: ClassificationRuleRow } | null = null;
  let activityType: { value: SemanticActivityType; rule: ClassificationRuleRow } | null = null;
  let context: { value: string; rule: ClassificationRuleRow } | null = null;
  let relevance: { value: ContextRelevance; rule: ClassificationRuleRow } | null = null;
  const decisions: RuleDecisionRecord[] = [];

  for (const m of matches) {
    let wonSomething = false;

    if (!modality && m.rule.assignedModality) {
      modality = { value: m.rule.assignedModality, rule: m.rule };
      wonSomething = true;
      decisions.push({
        ruleId: m.rule.id,
        ruleName: m.rule.name,
        priority: m.rule.priority,
        specificity: m.specificity,
        outcome: "won_modality",
        reason: `Assigned category ${ACTIVITY_FAMILY_DEFINITIONS[m.rule.assignedModality]?.label ?? m.rule.assignedModality}`,
      });
    } else if (modality && m.rule.assignedModality) {
      decisions.push({
        ruleId: m.rule.id,
        ruleName: m.rule.name,
        priority: m.rule.priority,
        specificity: m.specificity,
        outcome: "lost_lower_precedence",
        reason: `Superseded by ${modality.rule.name} (priority ${modality.rule.priority})`,
      });
    }

    if (!activityType && m.rule.assignedActivityType) {
      const effectiveFamily = modality?.value ?? null;
      if (!effectiveFamily || isActivityTypePermittedForFamily(effectiveFamily, m.rule.assignedActivityType)) {
        activityType = { value: m.rule.assignedActivityType, rule: m.rule };
        wonSomething = true;
        decisions.push({
          ruleId: m.rule.id,
          ruleName: m.rule.name,
          priority: m.rule.priority,
          specificity: m.specificity,
          outcome: "won_activity_type",
          reason: `Assigned activity type ${m.rule.assignedActivityType}`,
        });
      } else {
        decisions.push({
          ruleId: m.rule.id,
          ruleName: m.rule.name,
          priority: m.rule.priority,
          specificity: m.specificity,
          outcome: "incompatible_type_discarded",
          reason: `Type ${m.rule.assignedActivityType} is incompatible with winning category ${effectiveFamily}`,
        });
      }
    }

    if (!context && m.rule.assignedContext) {
      context = { value: m.rule.assignedContext, rule: m.rule };
      wonSomething = true;
      decisions.push({
        ruleId: m.rule.id,
        ruleName: m.rule.name,
        priority: m.rule.priority,
        specificity: m.specificity,
        outcome: "won_context",
        reason: `Assigned context ${m.rule.assignedContext}`,
      });
    } else if (context && m.rule.assignedContext && !wonSomething) {
      decisions.push({
        ruleId: m.rule.id,
        ruleName: m.rule.name,
        priority: m.rule.priority,
        specificity: m.specificity,
        outcome: "lost_lower_precedence",
        reason: `Context superseded by ${context.rule.name}`,
      });
    }

    if (!relevance && m.rule.defaultRelevance) {
      relevance = { value: m.rule.defaultRelevance, rule: m.rule };
      decisions.push({
        ruleId: m.rule.id,
        ruleName: m.rule.name,
        priority: m.rule.priority,
        specificity: m.specificity,
        outcome: "won_relevance",
        reason: `Assigned relevance ${m.rule.defaultRelevance}`,
      });
    }
  }

  return { modality, activityType, context, relevance, matched: matches, decisions };
}

export function classifyObservation(
  obs: ObservationFeatures,
  ctx: ClassificationContext = {},
): ClassificationResult {
  // Tier 0: Sensor-confirmed OS absence ALWAYS takes precedence over personal rules and catalog
  if (obs.isAfk) {
    return {
      modality: "idle_away",
      activityType: "idle_away",
      confidence: null,
      provenance: "SENSOR_OBSERVED",
      evidence: [{ kind: "SENSOR_AFK", reference: "afk_state" }],
      context: null,
      contextProvenance: null,
      relevance: null,
      matchedRuleIds: [],
      ruleDecisions: [],
      matchedSystemRuleId: "sensor.afk",
      matchedSystemGroup: "Confirmed away",
      catalogVersion: COMPILED_CATALOG.version,
    };
  }

  const system = suggestFromCatalog(obs, ctx.disabledSystemRuleIds);
  const {
    modality: ruleModality,
    activityType: ruleActivityType,
    context: ruleContext,
    relevance: ruleRelevance,
    matched,
    decisions,
  } = applyPersonalRules(obs, ctx.rules ?? []);

  const evidence: ClassificationEvidence[] = [];
  let modalityValue: ActivityModality = system.family;
  let activityTypeValue: SemanticActivityType = system.type;
  let provenance: ClaimProvenance = "CONTEXT_HEURISTIC";
  let contextValue: string | null = system.context;
  let contextProvenance: ClaimProvenance | null = system.context ? "CONTEXT_HEURISTIC" : null;

  if (system.id !== "fallback") {
    evidence.push({ kind: "SYSTEM_CATALOG", reference: `${system.catalogVersion}:${system.id}` });
  }

  if (ruleModality) {
    const familyChanged = ruleModality.value !== system.family;
    modalityValue = ruleModality.value;
    provenance = "USER_RULE";
    evidence.push({ kind: "USER_RULE", reference: `rule:${ruleModality.rule.id}` });

    if (ruleActivityType && isActivityTypePermittedForFamily(modalityValue, ruleActivityType.value)) {
      activityTypeValue = ruleActivityType.value;
    } else if (familyChanged) {
      activityTypeValue = modalityValue === "idle_away" ? "idle_away" : "unknown";
      contextValue = null;
      contextProvenance = null;
    }
  } else if (
    ruleActivityType &&
    isActivityTypePermittedForFamily(modalityValue, ruleActivityType.value)
  ) {
    activityTypeValue = ruleActivityType.value;
    evidence.push({ kind: "USER_RULE", reference: `rule:${ruleActivityType.rule.id}` });
  }

  if (ruleContext) {
    contextValue = ruleContext.value;
    contextProvenance = "USER_RULE";
    if (!evidence.some((e) => e.reference === `rule:${ruleContext.rule.id}`)) {
      evidence.push({ kind: "USER_RULE", reference: `rule:${ruleContext.rule.id}` });
    }
  }

  return {
    modality: modalityValue,
    activityType: activityTypeValue,
    confidence: null,
    provenance,
    evidence,
    context: contextValue,
    contextProvenance,
    relevance: ruleRelevance ? ruleRelevance.value : null,
    matchedRuleIds: matched.map((m) => m.rule.id),
    ruleDecisions: decisions,
    matchedSystemRuleId: system.id === "fallback" ? null : system.id,
    matchedSystemGroup: system.id === "fallback" ? null : system.group,
    catalogVersion: system.catalogVersion,
  };
}

function overrideApplies(
  ov: ClassificationOverrideRecord,
  block: { start: number; end: number; application: string },
): boolean {
  const windowOverlap = ov.targetTimeWindowStart < block.end && ov.targetTimeWindowEnd > block.start;
  if (!windowOverlap) return false;
  if (!ov.targetApplication) return true;
  const ovNorm = normalizeAppBasename(ov.targetApplication);
  const blockNorm = normalizeAppBasename(block.application);
  if (ovNorm && blockNorm && ovNorm === blockNorm) return true;
  return new RegExp(escapeLiteralRegex(ov.targetApplication), "i").test(block.application);
}

export function extractProjectContext(title: string, app: string): string | null {
  void app;
  if (!title) return null;
  const bracketMatch = title.match(/\[([a-zA-Z0-9_\-.]+)\]/);
  if (bracketMatch && bracketMatch[1]) return bracketMatch[1];

  const parts = title
    .split(/\s+[-—–·|]\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    const last = parts[parts.length - 1]!;
    if (
      /\b(visual studio code|vscode|cursor|antigravity|antigravity ide|windsurf|vscodium|pycharm|webstorm|sublime)\b/i.test(
        last,
      ) &&
      parts.length >= 3
    ) {
      return parts[parts.length - 2] ?? null;
    }
    if (!/\b(visual studio code|vscode|cursor|antigravity|windsurf)\b/i.test(parts[1]!)) {
      return parts[1] ?? null;
    }
  }
  return null;
}

export function extractDocContext(domain: string | null, title: string): string | null {
  const dom = normalizeHostName(domain ?? "");
  if (dom.includes("tanstack")) {
    if (/\brouter\b/i.test(title)) return "TanStack Router";
    if (/\bquery\b/i.test(title)) return "TanStack Query";
    return "TanStack";
  }
  if (dom === "react.dev") return "React";
  if (dom === "nextjs.org") return "Next.js";
  if (dom === "python.org" || dom === "docs.python.org") return "Python";
  if (dom === "developer.mozilla.org") return "MDN Web Docs";
  if (dom === "rust-lang.org" || dom === "docs.rs" || dom === "doc.rust-lang.org") return "Rust Docs";
  if (title) {
    const docMatch = title.match(/([a-zA-Z0-9_.-]+)\s+(?:docs|documentation|guide|api)/i);
    if (docMatch && docMatch[1]) return docMatch[1];
  }
  return dom || null;
}

export function extractMediaContext(title: string, domain: string | null): string | null {
  const dom = normalizeHostName(domain ?? "");
  if (dom === "open.spotify.com" || dom === "spotify.com" || dom === "music.youtube.com") return "Music";
  if (/\b(music|lofi|ost|song|playlist|synthwave|ambient)\b/i.test(title)) return "Music";
  const cleaned = title.replace(/\s*[-—–|]\s*(?:YouTube|Netflix|Twitch).*$/i, "").trim();
  return cleaned.slice(0, 60) || null;
}

function safelyExtractPrContext(url?: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (normalizeHostName(u.hostname) !== "github.com") return null;
    const m = u.pathname.match(/\/[^/]+\/[^/]+\/pull\/(\d+)/i);
    if (m?.[1]) return `PR #${m[1]}`;
  } catch {
    return null;
  }
  return null;
}

export function inferActivityType(
  modality: ActivityModality,
  obs: ObservationFeatures,
  disabledSystemRuleIds?: ReadonlySet<string> | readonly string[],
): { activityType: SemanticActivityType; context: string | null } {
  const suggestion = suggestFromCatalog(obs, disabledSystemRuleIds);
  if (suggestion.family === modality) {
    return {
      activityType: suggestion.type,
      context: suggestion.context,
    };
  }
  if (modality === "idle_away") {
    return { activityType: "idle_away", context: null };
  }
  return { activityType: "unknown", context: null };
}

export interface BlockSemanticsRequest {
  start: number;
  end: number;
  application: string;
  domain?: string | null;
  title: string;
  url?: string | null;
  isAfk?: boolean;
  source?: string;
}

export interface BlockSemantics {
  primaryModality: ActivityModality;
  primaryConfidence: number | null;
  primaryProvenance: ClaimProvenance;
  activityType: SemanticActivityType;
  evidence: ClassificationEvidence[];
  context: string | null;
  contextProvenance: ClaimProvenance | null;
  relevance: ContextRelevance | null;
  matchedRuleIds: string[];
  ruleDecisions: RuleDecisionRecord[];
  matchedSystemRuleId: string | null;
  matchedSystemGroup: string | null;
  catalogVersion: string;
}

export function resolveBlockSemantics(
  block: BlockSemanticsRequest,
  ctx: ClassificationContext = {},
): BlockSemantics {
  const obsFeatures: ObservationFeatures = {
    application: block.application,
    title: block.title,
    domain: block.domain,
    url: block.url,
    isAfk: block.isAfk,
    source: block.source,
  };

  const base = classifyObservation(obsFeatures, ctx);

  let primaryModality = base.modality;
  let primaryConfidence = base.confidence;
  let primaryProvenance = base.provenance;
  let evidence = [...base.evidence];
  let activityType: SemanticActivityType = base.activityType;
  let contextValue = base.context;
  let contextProvenance = base.contextProvenance;

  if (!contextProvenance || contextProvenance === "CONTEXT_HEURISTIC") {
    if (base.matchedSystemRuleId === "host.github.com.pr-files" || contextValue === "Pull request") {
      const prCtx = safelyExtractPrContext(block.url);
      if (prCtx) {
        contextValue = prCtx;
        contextProvenance = "CONTEXT_HEURISTIC";
      }
    } else if (primaryModality === "development" && !contextValue && block.title) {
      const proj = extractProjectContext(block.title, block.application);
      if (proj) {
        contextValue = proj;
        contextProvenance = "CONTEXT_HEURISTIC";
      }
    }
  }

  // Confirmed OS AFK cannot be converted to active work by overrides either unless explicit,
  // but occurrence overrides run on eligible slices (never silently default to Development).
  const matchingOverrides = (ctx.overrides ?? []).filter((ov) =>
    overrideApplies(ov, { start: block.start, end: block.end, application: block.application }),
  );

  let modalityOverride: ClassificationOverrideRecord | null = null;
  let behaviorOverride: ClassificationOverrideRecord | null = null;
  let contextOverride: ClassificationOverrideRecord | null = null;

  for (const ov of matchingOverrides) {
    if (ov.targetClaimFamily === "CLASSIFICATION" && ov.targetClaimType === "MODALITY_PRIMARY") {
      modalityOverride = ov;
    } else if (
      ov.targetClaimFamily === "CLASSIFICATION" &&
      ov.targetClaimType === "INFERRED_BEHAVIOR"
    ) {
      behaviorOverride = ov;
    } else if (
      ov.targetClaimFamily === "INTENT_ASSOCIATION" &&
      ov.targetClaimType === "TOPIC_CONTEXT"
    ) {
      contextOverride = ov;
    }
  }

  if (modalityOverride && !block.isAfk) {
    const nextMod = modalityOverride.overriddenValue as ActivityModality;
    const familyChanged = nextMod !== primaryModality;
    primaryModality = nextMod;
    primaryProvenance = "USER_OVERRIDE";
    primaryConfidence = null;
    evidence = [{ kind: "USER_OVERRIDE", reference: `override:${modalityOverride.id}` }];

    if (familyChanged && !behaviorOverride) {
      activityType = primaryModality === "idle_away" ? "idle_away" : "unknown";
      if (!contextOverride) {
        contextValue = null;
        contextProvenance = null;
      }
    }
  }

  if (behaviorOverride && !block.isAfk) {
    const candidateType = behaviorOverride.overriddenValue as SemanticActivityType;
    if (isActivityTypePermittedForFamily(primaryModality, candidateType)) {
      activityType = candidateType;
      if (!evidence.some((e) => e.reference === `override:${behaviorOverride!.id}`)) {
        evidence.push({ kind: "USER_OVERRIDE", reference: `override:${behaviorOverride.id}` });
      }
    }
  }

  if (contextOverride && !block.isAfk) {
    contextValue = contextOverride.overriddenValue;
    contextProvenance = "USER_OVERRIDE";
    if (!evidence.some((e) => e.reference === `override:${contextOverride!.id}`)) {
      evidence.push({ kind: "USER_OVERRIDE", reference: `override:${contextOverride.id}` });
    }
  }

  return {
    primaryModality,
    primaryConfidence,
    primaryProvenance,
    activityType,
    evidence,
    context: contextValue,
    contextProvenance,
    relevance: base.relevance,
    matchedRuleIds: base.matchedRuleIds,
    ruleDecisions: base.ruleDecisions,
    matchedSystemRuleId: base.matchedSystemRuleId,
    matchedSystemGroup: base.matchedSystemGroup,
    catalogVersion: base.catalogVersion,
  };
}

export interface RulePreviewSample {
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

export interface RulePreviewResult {
  matchedCount: number;
  changedCount: number;
  samples: RulePreviewSample[];
}

export function previewRuleAgainstObservations(
  candidateRule: ClassificationRuleRow,
  observations: Array<ObservationFeatures & { id: string; startTime: string }>,
  existingRules: ClassificationRuleRow[],
  disabledSystemRuleIds?: ReadonlySet<string> | readonly string[],
): RulePreviewResult {
  const targetRules = [
    ...existingRules.filter((r) => r.id !== candidateRule.id),
    candidateRule,
  ];
  const samples: RulePreviewSample[] = [];
  let matchedCount = 0;
  let changedCount = 0;

  for (const obs of observations) {
    if (obs.isAfk) continue;
    const target = normalizeObservationTarget(obs);
    if (matchPersonalRule(candidateRule, obs, target) === null) continue;

    matchedCount++;
    const before = classifyObservation(obs, { rules: existingRules, disabledSystemRuleIds });
    const after = classifyObservation(obs, { rules: targetRules, disabledSystemRuleIds });

    const beforeLabel = [
      ACTIVITY_FAMILY_DEFINITIONS[before.modality]?.shortLabel ?? before.modality,
      before.context,
    ]
      .filter(Boolean)
      .join(" · ");
    const afterLabel = [
      ACTIVITY_FAMILY_DEFINITIONS[after.modality]?.shortLabel ?? after.modality,
      after.context,
    ]
      .filter(Boolean)
      .join(" · ");

    const changed =
      before.modality !== after.modality ||
      before.activityType !== after.activityType ||
      before.context !== after.context;
    if (changed) changedCount++;

    const loserDecision = after.ruleDecisions.find(
      (d) => d.ruleId === candidateRule.id && d.outcome === "lost_lower_precedence",
    );

    if (samples.length < 8) {
      samples.push({
        id: obs.id,
        startTime: obs.startTime,
        application: obs.application,
        title: obs.title,
        domain: obs.domain ?? null,
        priorLabel: beforeLabel,
        proposedLabel: afterLabel,
        competingRuleName: loserDecision ? loserDecision.reason : null,
        changed,
      });
    }
  }

  return { matchedCount, changedCount, samples };
}
