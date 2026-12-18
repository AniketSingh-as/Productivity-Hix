import type { ReactNode } from "react";
import { Clock } from "lucide-react";

/**
 * Shared metric ribbon: one hairline-divided strip of the day's / period's
 * key quantities. Replaces the three near-duplicate ribbons that used to
 * live inside Today, Sessions and Tasks.
 *
 * Grammar (P11): every quantity is type-labelled. The qualifier next to the
 * value names WHAT the number measures (planned / focused / observed /
 * estimated coverage) so a derived or third-party number can never silently
 * pose as the user's own. Amber marks attention, never guilt; success tone
 * is reserved for Achieved-type records and never used here as a score.
 */

export type StatStripState = "ready" | "loading" | "empty" | "insufficient";

export interface StatStripItem {
  id: string;
  label: string;
  /** Main quantity, rendered mono/tabular. An omitted value renders an honest em dash. */
  value?: ReactNode;
  /** What the number measures — always shown when a value exists. */
  qualifier?: string;
  /** Coverage or context line beneath (e.g. "2 of 3 estimated"). */
  subtext?: string;
  /** "attention" = amber signal; "positive" is reserved for achieved-type records. */
  emphasis?: "normal" | "attention" | "positive";
  state?: StatStripState;
}

interface StatStripProps {
  items: StatStripItem[];
  /** Whole-strip loading skeleton (per-item loading also available). */
  loading?: boolean;
  /** Optional bottom row: telemetry status, deep links, small honest notes. */
  footer?: ReactNode;
  className?: string;
}

const columnClass: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-2 md:grid-cols-4",
  5: "grid-cols-2 md:grid-cols-5",
  6: "grid-cols-2 md:grid-cols-3 lg:grid-cols-6",
};

function SkeletonCell() {
  return (
    <div className="p-4 sm:p-5 space-y-2" aria-hidden="true">
      <div className="h-3 w-20 bg-bg-secondary rounded animate-pulse" />
      <div className="h-6 w-14 bg-bg-secondary rounded animate-pulse" />
      <div className="h-2 w-24 bg-bg-secondary rounded animate-pulse" />
    </div>
  );
}

function StatCell({ item }: { item: StatStripItem }) {
  const state = item.state ?? "ready";
  const valueTone =
    item.emphasis === "attention"
      ? "text-warning"
      : item.emphasis === "positive"
      ? "text-success"
      : "text-text-primary";

  return (
    <div className="p-3.5 sm:p-4 min-w-0 bg-bg-card">
      <span className="flex items-center text-[11px] font-mono uppercase tracking-wider text-text-tertiary mb-1.5 truncate">
        {item.label}
      </span>

      {state === "loading" ? (
        <div className="space-y-2" aria-hidden="true">
          <div className="h-6 w-14 bg-bg-secondary rounded-[var(--radius-sm)] animate-pulse" />
          <div className="h-2 w-24 bg-bg-secondary rounded-[var(--radius-sm)] animate-pulse" />
        </div>
      ) : state === "insufficient" ? (
        <div className="flex items-center gap-1.5 text-xs font-medium text-text-secondary py-1">
          <Clock size={13} className="shrink-0 text-text-tertiary" aria-hidden="true" />
          <span>Collecting data</span>
        </div>
      ) : (
        <>
          <div
            className={`text-xl sm:text-[22px] font-semibold font-mono tabular-nums tracking-tight leading-tight ${valueTone}`}
          >
            {(item.value ?? "—") as ReactNode}
          </div>
          {state === "empty" ? (
            <p className="text-xs text-text-tertiary mt-0.5">
              {item.subtext ?? "No data recorded yet"}
            </p>
          ) : (
            <>
              {item.qualifier && (
                <p className="text-xs text-text-secondary mt-0.5">{item.qualifier}</p>
              )}
              {item.subtext && (
                <p className="text-xs text-text-tertiary mt-0.5">{item.subtext}</p>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

export function StatStrip({
  items,
  loading = false,
  footer,
  className = "",
}: StatStripProps) {
  const columns = Math.min(Math.max(items.length, 1), 6);

  return (
    <div
      className={`rounded-[var(--radius-md)] border border-border-default bg-bg-card overflow-hidden ${className}`}
    >
      <div
        className={`grid ${columnClass[columns]} divide-y sm:divide-y-0 sm:divide-x divide-border-subtle`}
      >
        {loading
          ? items.map((item) => <SkeletonCell key={item.id} />)
          : items.map((item) => <StatCell key={item.id} item={item} />)}
      </div>
      {footer && (
        <div className="border-t border-border-subtle bg-bg-secondary px-4 sm:px-5 py-2.5">
          {footer}
        </div>
      )}
    </div>
  );
}
