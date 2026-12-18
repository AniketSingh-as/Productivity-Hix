"use client";

import React from "react";
import Link from "next/link";
import { useAIStatus } from "../../api/queries";

export function AiInsightsSection() {
  const aiStatus = useAIStatus();
  const data = aiStatus.data;

  const statusText = aiStatus.isError
    ? "Status unavailable"
    : aiStatus.isLoading && !data
    ? "Checking provider…"
    : data?.configured
    ? data.ready
      ? `Ready (${data.provider ?? "provider"}${data.model ? ` · ${data.model}` : ""})`
      : `Configured (${data.provider ?? "provider"}) — runtime not ready`
    : "Not configured (no provider key set)";

  return (
    <div className="space-y-8">
      <section aria-labelledby="settings-ai-heading" className="space-y-1">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-border-subtle">
          <h2
            id="settings-ai-heading"
            className="text-[20px] font-semibold tracking-tight text-text-primary"
          >
            AI and insights
          </h2>
          <Link
            href="/ai"
            className="text-[13px] font-medium text-[var(--accent-default)] hover:underline shrink-0"
          >
            Open AI Chat
          </Link>
        </div>

        <div className="divide-y divide-border-subtle">
          <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="space-y-1">
              <span className="text-[15px] font-medium text-text-primary block">
                Provider configuration
              </span>
              <p className="text-[13px] text-text-secondary">
                Configured on the API server (`AI_PROVIDER`, `AI_MODEL`, provider API key).
              </p>
            </div>
            <span className="text-[13px] font-medium text-text-primary shrink-0">
              {statusText}
            </span>
          </div>

          <div className="py-4 space-y-1">
            <span className="text-[15px] font-medium text-text-primary block">
              Current chat context boundary
            </span>
            <p className="text-[13px] text-text-secondary leading-relaxed">
              In the current chat implementation, ProductiveHix AI receives only your active conversation transcript. It does not automatically read your tasks, daily plans, sessions, Timeline blocks, raw telemetry titles, check-ins, or learning database.
            </p>
          </div>

          <div className="py-4 space-y-1">
            <span className="text-[15px] font-medium text-text-primary block">
              Background processing
            </span>
            <p className="text-[13px] text-text-secondary leading-relaxed">
              No background AI pipeline sends your telemetry to external AI providers automatically. Provider calls occur only when you submit a message in AI Chat.
            </p>
          </div>

          <div className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-1">
              <span className="text-[15px] font-medium text-text-primary block">
                Deterministic Insights and Patterns
              </span>
              <p className="text-[13px] text-text-secondary">
                Insights and Patterns are computed locally by analytics rules, not an LLM.
              </p>
            </div>
            <div className="flex items-center gap-4 shrink-0">
              <Link
                href="/insights"
                className="text-[13px] font-medium text-[var(--accent-default)] hover:underline"
              >
                Insights
              </Link>
              <Link
                href="/patterns"
                className="text-[13px] font-medium text-[var(--accent-default)] hover:underline"
              >
                Patterns
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
