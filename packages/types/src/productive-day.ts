export interface ProductiveDayOptions {
  timezone?: string; // IANA timezone, e.g. "Asia/Kolkata", "America/New_York", "UTC"
  boundary?: string; // "HH:MM", default "00:00" (midnight)
}

export const DEFAULT_PRODUCTIVE_DAY_BOUNDARY = "00:00";

const BOUNDARY_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Canonicalizes the exact legacy "Asia/Calcutta" IANA alias to "Asia/Kolkata".
 * Rejects arbitrary malformed strings containing "calcutta" rather than rewriting them.
 */
export function normalizeIanaTimezone(tz: string | null | undefined): string | null {
  if (!tz) return null;
  const trimmed = tz.trim();
  if (!trimmed) return null;
  if (trimmed.toLowerCase() === "asia/calcutta") {
    return "Asia/Kolkata";
  }
  return trimmed;
}

/**
 * Validates whether a timezone string is a real IANA zone accepted by Intl.DateTimeFormat.
 */
export function isValidIanaTimezone(tz: string | null | undefined): boolean {
  const normalized = normalizeIanaTimezone(tz);
  if (!normalized) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: normalized }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves the effective IANA timezone from an explicit candidate or runtime fallback,
 * canonicalizing exact legacy "Asia/Calcutta" -> "Asia/Kolkata".
 */
export function resolveEffectiveTimezone(preferred?: string | null): string {
  const normalized = normalizeIanaTimezone(preferred);
  if (normalized && isValidIanaTimezone(normalized)) {
    return normalized;
  }
  const detected =
    typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";
  return normalizeIanaTimezone(detected) ?? "UTC";
}

function parseBoundary(boundary?: string): { hour: number; minute: number; normalized: string } {
  const raw = (boundary ?? DEFAULT_PRODUCTIVE_DAY_BOUNDARY).trim();
  if (!BOUNDARY_PATTERN.test(raw)) {
    return { hour: 0, minute: 0, normalized: DEFAULT_PRODUCTIVE_DAY_BOUNDARY };
  }
  const [bHourStr, bMinuteStr] = raw.split(":");
  return {
    hour: parseInt(bHourStr ?? "0", 10),
    minute: parseInt(bMinuteStr ?? "0", 10),
    normalized: raw,
  };
}

function getLocalParts(date: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string) => {
    const val = parts.find((p) => p.type === type)?.value;
    return val ? parseInt(val, 10) : 0;
  };
  let hour = get("hour");
  if (hour === 24) hour = 0;
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour,
    minute: get("minute"),
    second: get("second"),
  };
}

function localWallTupleAsUtcMs(p: {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}): number {
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

/**
 * Resolves a date/instant into a ProductiveHix day string ("YYYY-MM-DD")
 * based on user timezone and productive day boundary.
 *
 * Rule:
 * If the local time in the specified timezone is strictly before the boundary
 * (e.g. 04:00 if configured), the timestamp belongs to the previous calendar day's
 * productive cycle. By default (00:00 boundary), it follows the local calendar day.
 */
export function resolveProductiveDay(
  instant: Date | number | string = new Date(),
  options?: ProductiveDayOptions
): string {
  if (typeof instant === "string" && /^\d{4}-\d{2}-\d{2}$/.test(instant.trim())) {
    return instant.trim();
  }

  const date = instant instanceof Date ? instant : new Date(instant);
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const { hour: bHour, minute: bMinute } = parseBoundary(options?.boundary);
  const timezone = resolveEffectiveTimezone(options?.timezone);

  const local = getLocalParts(safeDate, timezone);
  let { year, month, day } = local;

  if (local.hour < bHour || (local.hour === bHour && local.minute < bMinute)) {
    const prev = new Date(Date.UTC(year, month - 1, day - 1));
    year = prev.getUTCFullYear();
    month = prev.getUTCMonth() + 1;
    day = prev.getUTCDate();
  }

  const mm = month.toString().padStart(2, "0");
  const dd = day.toString().padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

/**
 * Resolves the next ProductiveHix date relative to the current resolved ProductiveHix date.
 */
export function resolveTomorrowProductiveDay(
  instant: Date | number | string = new Date(),
  options?: ProductiveDayOptions
): string {
  const currentProductiveDate = resolveProductiveDay(instant, options);
  const [y, m, d] = currentProductiveDate.split("-").map((num) => parseInt(num, 10));
  const tomorrow = new Date(Date.UTC(y, m - 1, d + 1));
  const nextY = tomorrow.getUTCFullYear();
  const nextM = (tomorrow.getUTCMonth() + 1).toString().padStart(2, "0");
  const nextD = tomorrow.getUTCDate().toString().padStart(2, "0");
  return `${nextY}-${nextM}-${nextD}`;
}

export function formatProductiveDateLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map((num) => parseInt(num, 10));
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return dt.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export interface LocalDayInterval {
  localDate: string; // "YYYY-MM-DD"
  timezone: string;
  start: Date;
  end: Date;
  startIso: string;
  endIso: string;
  durationMs: number;
}

export interface ProductiveDayInterval extends LocalDayInterval {
  productiveDate: string; // "YYYY-MM-DD"
  boundary: string; // "HH:MM"
}

/**
 * Converts a local calendar date and wall time (YYYY, MM, DD, HH, MM, SS) in an IANA
 * timezone into a deterministic UTC Date.
 *
 * Explicit DST transition policy:
 * - **Spring-forward gap** (e.g., 02:30 on a skip day where 02:00 jumps to 03:00):
 *   Returns the earliest valid UTC instant whose local wall clock is >= the target time
 *   (e.g., 03:00 EDT), ensuring [start, end) intervals remain contiguous and match
 *   `resolveProductiveDay` at the rollover instant.
 * - **Fall-back overlap** (e.g., 01:30 occurring twice in EDT then EST):
 *   Returns the earlier UTC occurrence (EDT) so adjacent day boundaries never invert or overlap.
 */
export function localDateTimeToUtc(
  year: number,
  month: number, // 1-12
  day: number,   // 1-31
  hour: number,
  minute: number,
  second: number,
  timeZone: string
): Date {
  const tz = resolveEffectiveTimezone(timeZone);
  const targetWallMs = Date.UTC(year, month - 1, day, hour, minute, second);

  // Iterative fixed-point guess, then check DST neighborhood (-2h .. +2h) in 1s ceiling search
  // to eliminate spring-forward oscillation and select the earliest matching occurrence on fall-back.
  let guess = new Date(targetWallMs);
  for (let i = 0; i < 4; i++) {
    const local = getLocalParts(guess, tz);
    const diff = targetWallMs - localWallTupleAsUtcMs(local);
    if (diff === 0) break;
    guess = new Date(guess.getTime() + diff);
  }

  // Binary search [lo, hi] for the earliest second in [approx - 2h, approx + 2h]
  // where localWallTupleAsUtcMs(getLocalParts(t, tz)) >= targetWallMs.
  let lo = guess.getTime() - 2 * 60 * 60 * 1000;
  let hi = guess.getTime() + 2 * 60 * 60 * 1000;

  // Snap to integer seconds
  lo = Math.floor(lo / 1000) * 1000;
  hi = Math.ceil(hi / 1000) * 1000;

  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2000) * 1000;
    const localWall = localWallTupleAsUtcMs(getLocalParts(new Date(mid), tz));
    if (localWall >= targetWallMs) {
      hi = mid;
    } else {
      lo = mid + 1000;
    }
  }

  return new Date(lo);
}

/**
 * Resolves the canonical half-open [start, end) temporal interval for a local calendar date
 * (midnight to midnight in `timezone`). Calendar-only consumers (such as Timeline daily view)
 * rely on this function always using 00:00..24:00 boundaries.
 */
export function resolveLocalDayInterval(
  localDateOrInstant: string | Date | number = new Date(),
  options?: ProductiveDayOptions
): LocalDayInterval {
  const timezone = resolveEffectiveTimezone(options?.timezone);
  let localDate: string;

  if (typeof localDateOrInstant === "string" && /^\d{4}-\d{2}-\d{2}$/.test(localDateOrInstant.trim())) {
    localDate = localDateOrInstant.trim();
  } else {
    const date = localDateOrInstant instanceof Date ? localDateOrInstant : new Date(localDateOrInstant);
    const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
    const parts = getLocalParts(safeDate, timezone);
    localDate = `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
  }

  const [y, m, d] = localDate.split("-").map((num) => parseInt(num, 10));
  const start = localDateTimeToUtc(y, m, d, 0, 0, 0, timezone);

  const nextCal = new Date(Date.UTC(y, m - 1, d + 1));
  const nextY = nextCal.getUTCFullYear();
  const nextM = nextCal.getUTCMonth() + 1;
  const nextD = nextCal.getUTCDate();
  const end = localDateTimeToUtc(nextY, nextM, nextD, 0, 0, 0, timezone);

  return {
    localDate,
    timezone,
    start,
    end,
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    durationMs: end.getTime() - start.getTime(),
  };
}

/**
 * Resolves the canonical half-open [start, end) productive-day interval for the given
 * productive date string ("YYYY-MM-DD") or instant using the user's IANA timezone and
 * `dayBoundary` wall clock ("HH:MM").
 *
 * Example (04:00 boundary in Asia/Kolkata):
 * `resolveProductiveDayInterval("2026-12-16", { timezone: "Asia/Kolkata", boundary: "04:00" })`
 * returns `[2026-12-16 04:00 IST, 2026-12-17 04:00 IST)`.
 */
export function resolveProductiveDayInterval(
  localDateOrInstant: string | Date | number = new Date(),
  options?: ProductiveDayOptions
): ProductiveDayInterval {
  const timezone = resolveEffectiveTimezone(options?.timezone);
  const { hour, minute, normalized: boundary } = parseBoundary(options?.boundary);
  const productiveDate = resolveProductiveDay(localDateOrInstant, { timezone, boundary });

  const [y, m, d] = productiveDate.split("-").map((num) => parseInt(num, 10));
  const start = localDateTimeToUtc(y, m, d, hour, minute, 0, timezone);

  const nextCal = new Date(Date.UTC(y, m - 1, d + 1));
  const nextY = nextCal.getUTCFullYear();
  const nextM = nextCal.getUTCMonth() + 1;
  const nextD = nextCal.getUTCDate();
  const end = localDateTimeToUtc(nextY, nextM, nextD, hour, minute, 0, timezone);

  return {
    localDate: productiveDate,
    productiveDate,
    boundary,
    timezone,
    start,
    end,
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    durationMs: end.getTime() - start.getTime(),
  };
}

/**
 * Computes the current productive day and the exact next real rollover instant/weekday,
 * for accurate display in Settings rollover previews and day-boundary schedulers.
 */
export function resolveNextProductiveRollover(
  instant: Date | number | string = new Date(),
  options?: ProductiveDayOptions
): {
  currentProductiveDate: string;
  currentWeekday: string;
  nextRolloverAt: Date;
  nextRolloverWeekday: string;
  boundary: string;
  timezone: string;
} {
  const interval = resolveProductiveDayInterval(instant, options);
  const [y, m, d] = interval.productiveDate.split("-").map((n) => parseInt(n, 10));
  const currentWeekday = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).toLocaleDateString("en-US", {
    weekday: "long",
    timeZone: "UTC",
  });
  const nextRolloverWeekday = interval.end.toLocaleDateString("en-US", {
    weekday: "long",
    timeZone: interval.timezone,
  });

  return {
    currentProductiveDate: interval.productiveDate,
    currentWeekday,
    nextRolloverAt: interval.end,
    nextRolloverWeekday,
    boundary: interval.boundary,
    timezone: interval.timezone,
  };
}

/**
 * Determines all local calendar dates intersecting a half-open temporal range [start, end)
 * using the user's authoritative IANA timezone.
 */
export function getDatesIntersectingInterval(
  start: Date,
  end: Date,
  timezone = "UTC"
): Array<{ localDate: string; interval: LocalDayInterval }> {
  const tz = resolveEffectiveTimezone(timezone);
  if (end.getTime() <= start.getTime()) {
    const iv = resolveLocalDayInterval(start, { timezone: tz });
    return [{ localDate: iv.localDate, interval: iv }];
  }

  const results: Array<{ localDate: string; interval: LocalDayInterval }> = [];
  let currentLocalDate = resolveLocalDayInterval(start, { timezone: tz }).localDate;

  while (true) {
    const iv = resolveLocalDayInterval(currentLocalDate, { timezone: tz });
    if (iv.start.getTime() >= end.getTime()) {
      break;
    }
    if (start.getTime() < iv.end.getTime() && end.getTime() > iv.start.getTime()) {
      results.push({ localDate: iv.localDate, interval: iv });
    }
    const [y, m, d] = currentLocalDate.split("-").map((num) => parseInt(num, 10));
    const nextCal = new Date(Date.UTC(y, m - 1, d + 1));
    const nextM = (nextCal.getUTCMonth() + 1).toString().padStart(2, "0");
    const nextD = nextCal.getUTCDate().toString().padStart(2, "0");
    currentLocalDate = `${nextCal.getUTCFullYear()}-${nextM}-${nextD}`;
  }

  return results;
}
