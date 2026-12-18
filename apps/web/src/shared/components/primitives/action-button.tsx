import React from "react";

export type ActionButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ActionButtonSize = "sm" | "md";

export interface ActionButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ActionButtonVariant;
  size?: ActionButtonSize;
}

const variantClasses: Record<ActionButtonVariant, string> = {
  primary:
    "bg-accent-default text-accent-foreground border border-transparent hover:bg-accent-hover",
  secondary:
    "bg-bg-card text-text-primary border border-border-default hover:bg-bg-secondary hover:border-border-strong",
  ghost:
    "bg-transparent text-text-secondary border border-transparent hover:bg-bg-secondary hover:text-text-primary",
  danger:
    "bg-error/10 text-error border border-error/25 hover:bg-error/15",
};

const sizeClasses: Record<ActionButtonSize, string> = {
  sm: "min-h-[36px] sm:min-h-[32px] px-2.5 text-xs gap-1.5",
  md: "min-h-[44px] sm:min-h-[36px] px-3 text-xs sm:text-[13px] gap-2",
};

/**
 * Shared control button adhering to ProductiveHix's 6px control radius,
 * 36px desktop height, >=44px mobile touch target, and accessible contrast.
 */
export function ActionButton({
  variant = "secondary",
  size = "md",
  type = "button",
  className = "",
  children,
  ...props
}: ActionButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center rounded-[var(--radius-sm)] font-medium transition-colors duration-150 whitespace-nowrap disabled:opacity-50 ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
