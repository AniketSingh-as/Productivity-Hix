import React from "react";

export interface ListRowProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  selected?: boolean;
  interactive?: boolean;
}

/**
 * Single-layer list row primitive for task, session, and plan lists.
 * Enforces >=44px touch/row height, min-w-0 truncation safety, and 150ms hover feedback.
 */
export function ListRow({
  children,
  selected = false,
  interactive = false,
  className = "",
  ...props
}: ListRowProps) {
  return (
    <div
      className={`flex min-w-0 items-center gap-3 px-3 py-2 min-h-[44px] transition-colors duration-150 ${
        selected ? "bg-accent-subtle" : "hover:bg-bg-secondary"
      } ${interactive ? "cursor-pointer" : ""} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
