"use client";

import React from "react";
import Link from "next/link";
import { CategoriesRulesManager } from "@features/timeline";

export function ClassificationSection() {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-border-subtle">
        <div>
          <h2 className="text-[20px] font-semibold tracking-tight text-text-primary">
            Activity rules
          </h2>
          <p className="text-[13px] text-text-secondary mt-1">
            Review how Timeline labels activity. Changes here also apply in Timeline.
          </p>
        </div>
        <Link
          href="/timeline"
          className="text-[13px] font-medium text-[var(--accent-default)] hover:underline shrink-0 self-start sm:self-center"
        >
          Open Timeline
        </Link>
      </div>

      <CategoriesRulesManager />
    </div>
  );
}
