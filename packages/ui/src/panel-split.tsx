import * as React from "react";
import {
  Group,
  Panel as BasePanel,
  Separator as BaseSeparator,
  type GroupProps,
  type PanelProps,
  type SeparatorProps,
} from "react-resizable-panels";

export interface ResizablePanelGroupProps extends Omit<GroupProps, "orientation"> {
  orientation?: "horizontal" | "vertical";
  className?: string;
  children: React.ReactNode;
}

export function PanelGroup({
  orientation = "horizontal",
  className = "",
  children,
  ...props
}: ResizablePanelGroupProps) {
  return (
    <Group
      orientation={orientation}
      className={`flex w-full h-full overflow-hidden ${className}`}
      {...props}
    >
      {children}
    </Group>
  );
}

export function Panel({
  className = "",
  children,
  ...props
}: PanelProps & { className?: string; children?: React.ReactNode }) {
  return (
    <BasePanel className={`overflow-auto ${className}`} {...props}>
      {children}
    </BasePanel>
  );
}

export function PanelResizeHandle({
  className = "",
  disabled = false,
  ...props
}: SeparatorProps & { className?: string }) {
  return (
    <BaseSeparator
      disabled={disabled}
      className={`group relative flex items-center justify-center transition-colors select-none outline-none focus-visible:ring-1 focus-visible:ring-[var(--border-focus)]
        data-[orientation=horizontal]:w-[6px] data-[orientation=horizontal]:cursor-col-resize data-[orientation=horizontal]:px-[2px]
        data-[orientation=vertical]:h-[6px] data-[orientation=vertical]:cursor-row-resize data-[orientation=vertical]:py-[2px]
        ${className}`}
      {...props}
    >
      <div className="w-full h-full rounded-full transition-colors bg-[var(--border-subtle)] group-hover:bg-[var(--border-strong)] group-active:bg-[var(--color-truth-intention)]" />
    </BaseSeparator>
  );
}

export { Group, BasePanel, BaseSeparator };

