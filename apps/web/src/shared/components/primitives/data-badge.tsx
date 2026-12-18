import React from "react";

export type BadgeVariant =
  | "default"
  | "neutral"
  | "accent"
  | "success"
  | "warning"
  | "error"
  | "outline";

interface DataBadgeProps {
  children?: React.ReactNode;
  label?: string;
  variant?: BadgeVariant;
  size?: "sm" | "md";
  className?: string;
  icon?: React.ComponentType<{ size?: number; className?: string }>;
}

const variantStyles: Record<BadgeVariant, string> = {
  default: "bg-bg-secondary text-text-secondary border-border-default",
  neutral: "bg-bg-secondary text-text-secondary border-border-default",
  accent: "bg-accent-subtle text-accent-default border-accent-default/25",
  success: "bg-success/10 text-success border-success/25",
  warning: "bg-warning/10 text-warning border-warning/25",
  error: "bg-error/10 text-error border-error/25",
  outline: "bg-transparent text-text-secondary border-border-default",
};

const sizeStyles = {
  sm: "text-[11px] px-1.5 py-0.5 rounded-[var(--radius-xs)]",
  md: "text-xs px-2 py-0.5 rounded-[var(--radius-sm)]",
};

export function DataBadge({
  children,
  label,
  variant = "default",
  size = "sm",
  className = "",
  icon: Icon,
}: DataBadgeProps) {
  const content = children ?? label;

  return (
    <span
      className={`inline-flex items-center gap-1 font-medium border ${variantStyles[variant]} ${sizeStyles[size]} ${className}`}
    >
      {Icon && <Icon size={size === "sm" ? 11 : 13} className="shrink-0" aria-hidden="true" />}
      <span>{content}</span>
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: string }) {
  const norm = priority.toLowerCase();
  let variant: BadgeVariant = "default";

  if (norm === "urgent" || norm === "p1") variant = "error";
  else if (norm === "high" || norm === "p2") variant = "warning";
  else if (norm === "medium" || norm === "p3") variant = "accent";
  else if (norm === "low") variant = "default";

  return <DataBadge variant={variant}>{priority.toUpperCase()}</DataBadge>;
}

export function OutcomeBadge({ outcome }: { outcome: string }) {
  const norm = outcome.toLowerCase();
  let variant: BadgeVariant = "default";

  if (norm === "achieved") variant = "success";
  else if (norm === "partially achieved" || norm === "partially_achieved") variant = "warning";
  else if (norm === "not achieved" || norm === "not_achieved") variant = "error";
  else variant = "default";

  return <DataBadge variant={variant}>{outcome}</DataBadge>;
}
