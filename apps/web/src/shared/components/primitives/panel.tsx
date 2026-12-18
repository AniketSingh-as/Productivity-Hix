import type { ReactNode } from "react";

/**
 * The shared card family for the redesigned surfaces.
 *
 * Design language contract (premium-calm, Linear/Rize inspired):
 * - Hairline borders (`border-border-subtle`), one elevation level
 *   (`shadow-xs`), rounded-xl corners. No gradients, no glow fills.
 * - Kicker: uppercase mono micro-label naming the card's content type.
 *   Every quantity and every list keeps a visible type label (P11).
 * - Values are mono/tabular. Amber is attention-only; emerald only marks
 *   achieved-type records; never decorative.
 */

export interface KickerProps {
  children: ReactNode;
  className?: string;
  /** Tone for attention-seeking kickers (amber), achieved (positive) etc. */
  tone?: "default" | "attention" | "positive" | "muted";
  icon?: ReactNode;
}

const kickerTone: Record<NonNullable<KickerProps["tone"]>, string> = {
  default: "text-text-secondary",
  muted: "text-text-tertiary",
  attention: "text-warning",
  positive: "text-success",
};

/**
 * Uppercase mono micro-label. The universal "what am I looking at" label
 * used on panel headers, strips and chips.
 */
export function Kicker({ children, className = "", tone = "default", icon }: KickerProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.1em] leading-none ${kickerTone[tone]} ${className}`}
    >
      {icon}
      {children}
    </span>
  );
}

export interface PanelProps {
  children: ReactNode;
  className?: string;
  /** Adds hover border affordance for cards that are themselves clickable. */
  interactive?: boolean;
  /** Add the standard inner padding (headers etc. manage their own). */
  padded?: boolean;
  /** Tighter padding variant for dense boards/lists. */
  dense?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
}

const panelPadding = { dense: "p-3.5 sm:p-4", normal: "p-4 sm:p-5" } as const;

export function Panel({
  children,
  className = "",
  interactive = false,
  padded = false,
  dense = false,
  onClick,
  ariaLabel,
}: PanelProps) {
  const base =
    "rounded-[var(--radius-md)] border border-border-default bg-bg-card overflow-hidden transition-colors duration-150";
  const interaction = interactive
    ? "hover:border-border-hover cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-default"
    : "";
  const padding = padded ? panelPadding[dense ? "dense" : "normal"] : "";

  return (
    <div
      onClick={onClick}
      aria-label={ariaLabel}
      className={`${base} ${interaction} ${padding} ${className}`}
    >
      {children}
    </div>
  );
}

export interface PanelHeaderProps {
  kicker?: ReactNode;
  icon?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

/**
 * Panel header grammar: kicker line (content type) + title + optional meta
 * on the left, actions on the right. Used by every redesigned surface so
 * headers read identically everywhere (rule 11 — identical presentation).
 */
export function PanelHeader({
  kicker,
  icon,
  title,
  meta,
  actions,
  className = "",
}: PanelHeaderProps) {
  return (
    <div
      className={`flex items-start justify-between gap-4 px-4 sm:px-5 pt-3.5 pb-2.5 ${className}`}
    >
      <div className="space-y-1 min-w-0">
        {kicker && <Kicker tone="muted" icon={icon}>{kicker}</Kicker>}
        <h2 className="text-[15px] font-semibold tracking-tight text-text-primary">
          {title}
        </h2>
        {meta && <div className="text-xs text-text-secondary">{meta}</div>}
      </div>
      {actions && <div className="flex items-center gap-1.5 shrink-0">{actions}</div>}
    </div>
  );
}

export function PanelFooter({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`border-t border-border-subtle bg-bg-secondary px-4 sm:px-5 py-2.5 text-xs text-text-secondary ${className}`}
    >
      {children}
    </div>
  );
}
