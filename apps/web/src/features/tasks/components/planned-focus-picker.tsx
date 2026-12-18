"use client";

import { useState, useRef, useEffect } from "react";
import { Clock, ChevronDown, Check } from "lucide-react";
import { FloatingMenu } from "./floating-menu";

export interface PlannedFocusPickerProps {
  /** Minutes; null = no estimate given (never coerced to a default). */
  value: number | null;
  onChange: (minutes: number | null) => void;
  disabled?: boolean;
  id?: string;
  className?: string;
  variant?: "default" | "tasks";
}

export const DURATION_PRESETS: Array<{ label: string; value: number }> = [
  { label: "15m", value: 15 },
  { label: "30m", value: 30 },
  { label: "45m", value: 45 },
  { label: "1h", value: 60 },
  { label: "1h 30m", value: 90 },
  { label: "2h", value: 120 },
  { label: "3h", value: 180 },
  { label: "4h", value: 240 },
];

export function formatPlannedDuration(mins: number | null | undefined): string {
  if (!mins || mins <= 0) return "–";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function PlannedFocusPicker({
  value,
  onChange,
  disabled = false,
  id,
  className = "",
  variant = "default",
}: PlannedFocusPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [unit, setUnit] = useState<"min" | "hr">("min");
  const [customInput, setCustomInput] = useState<string>(value ? String(value) : "");
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const minutesToUnitText = (mins: number, targetUnit: "min" | "hr"): string => {
    if (targetUnit === "min") return String(mins);
    const hours = Math.round((mins / 60) * 100) / 100;
    return String(hours);
  };

  const unitTextToMinutes = (raw: string, sourceUnit: "min" | "hr"): number => {
    const parsed = parseFloat(raw);
    if (isNaN(parsed) || parsed <= 0) return 0;
    const minutes = sourceUnit === "min" ? parsed : parsed * 60;
    return Math.round(minutes);
  };

  // Resync the text field when value changes from outside (presets, parents),
  // but never while the user is typing — rewriting the field mid-keystroke
  // snaps the caret to the end and mangles multi-digit entry.
  useEffect(() => {
    if (document.activeElement === inputRef.current) return;
    setCustomInput(value ? minutesToUnitText(value, unit) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const commitCustomInput = () => {
    const minutes = unitTextToMinutes(customInput, unit);
    const nextValue = minutes > 0 ? minutes : null;
    if (nextValue !== value) {
      onChange(nextValue);
    }
    setCustomInput(minutes > 0 ? minutesToUnitText(minutes, unit) : "");
  };

  const handleToggleUnit = () => {
    const nextUnit = unit === "min" ? "hr" : "min";
    setUnit(nextUnit);
    const currentMinutes = unitTextToMinutes(customInput, unit);
    setCustomInput(currentMinutes > 0 ? minutesToUnitText(currentMinutes, nextUnit) : "");
  };

  const handleSelectPreset = (presetValue: number) => {
    onChange(presetValue);
    setCustomInput(minutesToUnitText(presetValue, unit));
    setIsOpen(false);
  };

  const handleCustomSubmit = () => {
    commitCustomInput();
    setIsOpen(false);
  };

  const handleClearEstimate = () => {
    onChange(null);
    setCustomInput("");
    setIsOpen(false);
  };

  const isPresetSelected = value !== null && DURATION_PRESETS.some((p) => p.value === value);
  const isTasksVariant = variant === "tasks";

  return (
    <div ref={containerRef} className={`relative inline-block text-left ${className}`}>
      {/* Closed Control Trigger Button */}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="true"
        aria-expanded={isOpen}
        className={
          isTasksVariant
            ? "inline-flex items-center gap-1.5 h-8 px-2 rounded-md border border-transparent hover:border-tasks-edge bg-transparent hover:bg-tasks-selected/40 text-[13px] font-medium tabular-nums text-tasks-text transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
            : "w-full inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-bg-card border border-border-subtle hover:border-border-hover text-xs font-mono font-medium text-text-primary transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-2xs"
        }
        title="Select planned focus duration"
      >
        <div className="flex items-center gap-1.5 truncate">
          <Clock
            size={isTasksVariant ? 15 : 12}
            className={isTasksVariant ? "text-tasks-muted shrink-0" : "text-text-muted shrink-0"}
          />
          <span>{formatPlannedDuration(value)}</span>
        </div>
        <ChevronDown
          size={12}
          className={`shrink-0 transition-transform duration-150 ${
            isTasksVariant ? "text-tasks-muted" : "text-text-muted"
          } ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {/* Portal Dropdown Popover so overflow-x-auto lanes never clip it */}
      <FloatingMenu
        open={isOpen}
        anchorRef={triggerRef}
        onClose={() => {
          commitCustomInput();
          setIsOpen(false);
        }}
        align="left"
        estimatedHeight={320}
      >
        <div
          role="dialog"
          aria-label="Planned focus options"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className={`w-64 rounded-xl border p-3 shadow-xl ${
            isTasksVariant
              ? "border-tasks-edge bg-tasks-card text-tasks-text"
              : "border-border-hover bg-bg-card text-text-primary"
          }`}
        >
          <div
            className={`text-[10px] font-semibold uppercase tracking-wider px-1.5 pb-2 font-mono border-b mb-2 flex items-center justify-between ${
              isTasksVariant
                ? "text-tasks-muted border-tasks-divider"
                : "text-text-muted border-border-subtle/50"
            }`}
          >
            <span>Planned focus</span>
            <span className="text-[10px] lowercase font-normal">presets</span>
          </div>

          <div className="grid grid-cols-1 gap-1 mb-2.5">
            <button
              type="button"
              onClick={handleClearEstimate}
              className={`flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs font-mono transition-colors cursor-pointer text-left ${
                value === null
                  ? isTasksVariant
                    ? "bg-tasks-btn text-tasks-btn-text font-medium"
                    : "bg-text-primary text-bg-default font-medium shadow-2xs"
                  : isTasksVariant
                  ? "bg-tasks-canvas/60 hover:bg-tasks-card-hover text-tasks-muted hover:text-tasks-text border border-tasks-edge"
                  : "bg-bg-secondary/60 hover:bg-bg-secondary text-text-secondary hover:text-text-primary border border-border-subtle/50"
              }`}
            >
              <span>No estimate</span>
              {value === null && <Check size={11} className="shrink-0 stroke-[2.5]" />}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1 mb-2.5">
            {DURATION_PRESETS.map((preset) => {
              const isSelected = value === preset.value;
              return (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() => handleSelectPreset(preset.value)}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-md text-xs font-mono transition-colors cursor-pointer text-left ${
                    isSelected
                      ? isTasksVariant
                        ? "bg-tasks-btn text-tasks-btn-text font-medium"
                        : "bg-text-primary text-bg-default font-medium shadow-2xs"
                      : isTasksVariant
                      ? "bg-tasks-canvas/60 hover:bg-tasks-card-hover text-tasks-muted hover:text-tasks-text border border-tasks-edge"
                      : "bg-bg-secondary/60 hover:bg-bg-secondary text-text-secondary hover:text-text-primary border border-border-subtle/50"
                  }`}
                >
                  <span>{preset.label}</span>
                  {isSelected && <Check size={11} className="shrink-0 stroke-[2.5]" />}
                </button>
              );
            })}
          </div>

          <div
            className={`pt-2 border-t flex items-center gap-2 ${
              isTasksVariant ? "border-tasks-divider" : "border-border-subtle/60"
            }`}
          >
            <span className={`text-xs font-medium shrink-0 ${isTasksVariant ? "text-tasks-muted" : "text-text-muted"}`}>
              Custom
            </span>
            <div
              className={`flex items-center flex-1 border rounded-md px-2 py-1 transition-colors ${
                isTasksVariant
                  ? "bg-tasks-canvas/70 border-tasks-edge focus-within:border-tasks-accent"
                  : "bg-bg-secondary border-border-subtle focus-within:border-border-hover"
              }`}
            >
              <input
                ref={inputRef}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={customInput}
                onChange={(e) => {
                  const cleaned = e.target.value
                    .replace(/[^0-9.]/g, "")
                    .replace(/(\..*)\./g, "$1");
                  setCustomInput(cleaned);
                  if (cleaned && cleaned !== ".") {
                    const minutes = unitTextToMinutes(cleaned, unit);
                    if (minutes > 0) onChange(minutes);
                  } else {
                    onChange(null);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleCustomSubmit();
                  }
                }}
                placeholder={unit === "min" ? "120" : "1.5"}
                className="w-full bg-transparent text-xs font-mono outline-none text-right pr-1"
                title={unit === "min" ? "Enter custom duration in minutes" : "Enter custom duration in hours"}
              />
              <button
                type="button"
                onClick={handleToggleUnit}
                className="text-[10px] text-tasks-muted font-mono shrink-0 cursor-pointer hover:text-tasks-text transition-colors"
                title="Toggle between minutes and hours"
                aria-label={`Duration unit: ${unit}. Click to switch to ${unit === "min" ? "hours" : "minutes"}`}
              >
                {unit}
              </button>
            </div>
            <button
              type="button"
              onClick={handleCustomSubmit}
              className={`px-2 py-1 rounded border text-[11px] font-medium transition-colors cursor-pointer shrink-0 ${
                isTasksVariant
                  ? "bg-tasks-selected hover:bg-tasks-btn hover:text-tasks-btn-text text-tasks-text border-tasks-edge"
                  : "bg-bg-secondary hover:bg-bg-secondary/80 text-text-primary border-border-subtle"
              }`}
            >
              Set
            </button>
          </div>

          {!isPresetSelected && value !== null && value > 0 && (
            <div className="mt-1.5 text-[10px] text-tasks-muted font-mono text-center">
              Active: {value} min ({formatPlannedDuration(value)})
            </div>
          )}
        </div>
      </FloatingMenu>
    </div>
  );
}
