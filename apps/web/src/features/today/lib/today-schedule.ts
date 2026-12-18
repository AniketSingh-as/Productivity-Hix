import type { ProductiveDayOptions, Task } from "@repo/types";
import { DEFAULT_PRODUCTIVE_DAY_BOUNDARY, resolveProductiveDay } from "@repo/types";
import type { GoalColorRole } from "./today-plan";

export interface ScheduledDayBlock {
  task: Task;
  startMinuteOffset: number;
  durationMinutes: number;
  endMinuteOffset: number;
  startTimeLabel: string;
  endTimeLabel: string;
  colorRole: GoalColorRole;
  crossesDayEnd: boolean;
  /** Non-null when block overlaps another placed task or passes task deadline. */
  conflictTaskIds: string[];
  passesDeadline: boolean;
}

export interface ScheduleTotals {
  openMinutes: number;
  scheduledMinutes: number;
  unplacedMinutes: number;
  scheduledCount: number;
  unplacedCount: number;
}

/**
 * Parses `HH:MM` productive-day boundary into minutes from midnight (`0..1439`).
 */
export function parseBoundaryMinutes(boundary?: string): number {
  const raw = (boundary || DEFAULT_PRODUCTIVE_DAY_BOUNDARY).trim();
  const [hStr, mStr] = raw.split(":");
  const h = Number.parseInt(hStr || "0", 10);
  const m = Number.parseInt(mStr || "0", 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return Math.max(0, Math.min(23, h)) * 60 + Math.max(0, Math.min(59, m));
}

function formatZonedParts(date: Date, timezone: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string) => Number.parseInt(parts.find((p) => p.type === type)?.value || "0", 10);
  let hour = get("hour");
  if (hour === 24) hour = 0;
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour,
    minute: get("minute"),
  };
}

/**
 * Formats minute-of-productive-day (`0..1439` offset from `boundary`) into `"HH:mm"`.
 */
export function formatOffsetClock(offsetMinutes: number, boundary?: string): string {
  const boundaryMins = parseBoundaryMinutes(boundary);
  const total = ((boundaryMins + Math.round(offsetMinutes)) % 1440 + 1440) % 1440;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Converts a local clock `"HH:mm"` into an offset (`0..1425`) relative to `boundary`.
 * E.g. if `boundary = "04:00"`, `"03:00"` falls at minute 1380 (23h into the productive day).
 */
export function clockStringToOffset(clock: string, boundary?: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(clock.trim());
  if (!match) return null;
  const h = Number.parseInt(match[1], 10);
  const m = Number.parseInt(match[2], 10);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  const minsOfDay = h * 60 + m;
  const boundaryMins = parseBoundaryMinutes(boundary);
  return (minsOfDay - boundaryMins + 1440) % 1440;
}

export function snapOffsetMinutes(offsetMinutes: number, step = 15): number {
  const clamped = Math.max(0, Math.min(1440 - step, offsetMinutes));
  return Math.round(clamped / step) * step;
}

/**
 * Computes the minute offset within `targetDate` (relative to `dayOptions.boundary`)
 * for a task's `plannedStart` ISO instant, or null if invalid or belonging to a different day.
 */
export function resolvePlannedStartOffset(
  plannedStart: string | null | undefined,
  targetDate: string,
  dayOptions: Required<ProductiveDayOptions>,
): number | null {
  if (!plannedStart) return null;
  const date = new Date(plannedStart);
  if (Number.isNaN(date.getTime())) return null;

  const pDay = resolveProductiveDay(date, dayOptions);
  if (pDay !== targetDate) return null;

  const parts = formatZonedParts(date, dayOptions.timezone);
  const minsOfDay = parts.hour * 60 + parts.minute;
  const boundaryMins = parseBoundaryMinutes(dayOptions.boundary);
  return (minsOfDay - boundaryMins + 1440) % 1440;
}

/**
 * Converts a productive-day `(targetDate, offsetMinutes)` in `dayOptions.timezone`
 * to a canonical UTC ISO timestamp string (`toISOString()`).
 * Uses iterative `Intl.DateTimeFormat` alignment so non-browser IANA timezones
 * (including half-hour offsets like Asia/Kolkata and DST transitions) resolve
 * accurately to the intended local wall-clock instant.
 */
export function offsetToUtcIso(
  targetDate: string,
  offsetMinutes: number,
  dayOptions: Required<ProductiveDayOptions>,
): { iso: string; wallClockInvalidOrShifted: boolean } {
  const [baseY, baseM, baseD] = targetDate.split("-").map((n) => Number.parseInt(n, 10));
  const boundaryMins = parseBoundaryMinutes(dayOptions.boundary);
  const absoluteMins = boundaryMins + Math.round(offsetMinutes);
  const dayRoll = Math.floor(absoluteMins / 1440);
  const wrappedMins = ((absoluteMins % 1440) + 1440) % 1440;
  const targetH = Math.floor(wrappedMins / 60);
  const targetMin = wrappedMins % 60;

  const calDate = new Date(Date.UTC(baseY, baseM - 1, baseD + dayRoll, targetH, targetMin, 0, 0));
  const desiredCalUtcMs = calDate.getTime();

  let candidateMs = desiredCalUtcMs;
  for (let i = 0; i < 4; i += 1) {
    const p = formatZonedParts(new Date(candidateMs), dayOptions.timezone);
    const gotUtcMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0, 0);
    const diffMs = desiredCalUtcMs - gotUtcMs;
    if (diffMs === 0) break;
    candidateMs += diffMs;
  }

  const verified = formatZonedParts(new Date(candidateMs), dayOptions.timezone);
  const wallClockInvalidOrShifted =
    verified.hour !== targetH || verified.minute !== targetMin;

  return {
    iso: new Date(candidateMs).toISOString(),
    wallClockInvalidOrShifted,
  };
}

/**
 * Generates the 24 hourly labels of the configured productive day starting at `boundary`.
 */
export function buildDayGridHours(boundary?: string): Array<{
  hourIndex: number;
  offsetMinutes: number;
  label: string;
}> {
  const hours: Array<{ hourIndex: number; offsetMinutes: number; label: string }> = [];
  for (let i = 0; i < 24; i += 1) {
    const offsetMinutes = i * 60;
    hours.push({
      hourIndex: i,
      offsetMinutes,
      label: formatOffsetClock(offsetMinutes, boundary),
    });
  }
  return hours;
}

/**
 * Returns localized short range label like `"10:00 – 12:00"` for a task with valid
 * `plannedStart` matching `targetDate` and positive estimate.
 */
export function buildScheduledBlocks(params: {
  tasks: Task[];
  targetDate: string;
  dayOptions: Required<ProductiveDayOptions>;
  goalColorMap: Record<string, GoalColorRole>;
}): {
  blocks: ScheduledDayBlock[];
  totals: ScheduleTotals;
  staleOrOtherDayTaskIds: Set<string>;
} {
  const { tasks, targetDate, dayOptions, goalColorMap } = params;

  const blocks: ScheduledDayBlock[] = [];
  const staleOrOtherDayTaskIds = new Set<string>();
  let openMinutes = 0;
  let scheduledMinutes = 0;
  let scheduledCount = 0;

  for (const task of tasks) {
    if (task.status === "done" || task.status === "cancelled") continue;
    const est =
      task.plannedDurationMinutes != null && task.plannedDurationMinutes > 0
        ? task.plannedDurationMinutes
        : 0;
    openMinutes += est;

    if (!task.plannedStart) continue;
    const offset = resolvePlannedStartOffset(task.plannedStart, targetDate, dayOptions);
    if (offset === null) {
      staleOrOtherDayTaskIds.add(task.id);
      continue;
    }
    if (est <= 0) continue;

    const endOffset = offset + est;
    const crossesDayEnd = endOffset > 1440;
    const { iso: startIso } = offsetToUtcIso(targetDate, offset, dayOptions);
    const startMs = Date.parse(startIso);
    const endMs = startMs + est * 60_000;
    const dueMs = task.dueAt ? Date.parse(task.dueAt) : Number.NaN;
    const passesDeadline = Number.isFinite(dueMs) && endMs > dueMs;

    blocks.push({
      task,
      startMinuteOffset: offset,
      durationMinutes: est,
      endMinuteOffset: endOffset,
      startTimeLabel: formatOffsetClock(offset, dayOptions.boundary),
      endTimeLabel: formatOffsetClock(endOffset, dayOptions.boundary),
      colorRole: (task.goalId ? goalColorMap[task.goalId] : undefined) ?? "teal",
      crossesDayEnd,
      conflictTaskIds: [],
      passesDeadline,
    });

    scheduledMinutes += est;
    scheduledCount += 1;
  }

  // Pairwise overlap detection without modifying any task positions
  for (let i = 0; i < blocks.length; i += 1) {
    for (let j = i + 1; j < blocks.length; j += 1) {
      const a = blocks[i];
      const b = blocks[j];
      if (a.startMinuteOffset < b.endMinuteOffset && b.startMinuteOffset < a.endMinuteOffset) {
        a.conflictTaskIds.push(b.task.id);
        b.conflictTaskIds.push(a.task.id);
      }
    }
  }

  blocks.sort((a, b) => a.startMinuteOffset - b.startMinuteOffset);

  const openTaskCount = tasks.filter(
    (t) => t.status !== "done" && t.status !== "cancelled"
  ).length;

  return {
    blocks,
    totals: {
      openMinutes,
      scheduledMinutes,
      unplacedMinutes: Math.max(0, openMinutes - scheduledMinutes),
      scheduledCount,
      unplacedCount: Math.max(0, openTaskCount - scheduledCount),
    },
    staleOrOtherDayTaskIds,
  };
}

/**
 * Checks whether placing a task at `candidateStartOffset` with `durationMinutes`
 * conflicts with any other placed block OR pushes past its own `dueAt` deadline.
 */
export function evaluatePlacement(params: {
  task: Task;
  candidateStartOffset: number;
  targetDate: string;
  dayOptions: Required<ProductiveDayOptions>;
  existingBlocks: ScheduledDayBlock[];
}): {
  durationMinutes: number;
  startClock: string;
  endClock: string;
  isoStart: string;
  wallClockInvalidOrShifted: boolean;
  overlappingBlocks: ScheduledDayBlock[];
  passesDeadline: boolean;
  crossesDayEnd: boolean;
} {
  const { task, candidateStartOffset, targetDate, dayOptions, existingBlocks } = params;
  const durationMinutes =
    task.plannedDurationMinutes != null && task.plannedDurationMinutes > 0
      ? task.plannedDurationMinutes
      : 0;
  const candidateEndOffset = candidateStartOffset + durationMinutes;
  const overlappingBlocks = existingBlocks.filter(
    (b) =>
      b.task.id !== task.id &&
      candidateStartOffset < b.endMinuteOffset &&
      b.startMinuteOffset < candidateEndOffset
  );

  const { iso: isoStart, wallClockInvalidOrShifted } = offsetToUtcIso(
    targetDate,
    candidateStartOffset,
    dayOptions
  );
  const startMs = Date.parse(isoStart);
  const endMs = startMs + durationMinutes * 60_000;
  const dueMs = task.dueAt ? Date.parse(task.dueAt) : Number.NaN;
  const passesDeadline = Number.isFinite(dueMs) && durationMinutes > 0 && endMs > dueMs;

  return {
    durationMinutes,
    startClock: formatOffsetClock(candidateStartOffset, dayOptions.boundary),
    endClock: formatOffsetClock(candidateEndOffset, dayOptions.boundary),
    isoStart,
    wallClockInvalidOrShifted,
    overlappingBlocks,
    passesDeadline,
    crossesDayEnd: candidateEndOffset > 1440,
  };
}
