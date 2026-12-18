declare const process: { env?: Record<string, string | undefined> } | undefined;

export function isProductionBuild(): boolean {
  try {
    return typeof process !== "undefined" && process.env?.NODE_ENV === "production";
  } catch {
    return false;
  }
}

export function validateOriginUrl(raw: string | undefined | null, fallback: string): string {
  const candidate = raw?.trim();
  if (!candidate) return fallback;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.origin;
    }
  } catch {
    // Fall back safely on invalid origin strings
  }
  return fallback;
}

export function getDefaultApiOrigin(): string {
  const envVal =
    typeof process !== "undefined"
      ? process.env?.PRODUCTIVEHIX_API_URL ?? process.env?.VITE_API_URL
      : undefined;
  return validateOriginUrl(envVal, "http://localhost:5000");
}

export function getDefaultWebOrigin(): string {
  const envVal =
    typeof process !== "undefined"
      ? process.env?.PRODUCTIVEHIX_WEB_URL ?? process.env?.VITE_WEB_URL
      : undefined;
  return validateOriginUrl(envVal, "http://localhost:5173");
}

export function isWithinQuietWindow(
  nowMs: number,
  startStr: string,
  endStr: string,
  timezone?: string | null,
): boolean {
  try {
    const date = new Date(nowMs);
    let hour: number;
    let minute: number;

    if (timezone) {
      try {
        const parts = new Intl.DateTimeFormat("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
          timeZone: timezone,
        }).formatToParts(date);
        const hPart = parts.find((p) => p.type === "hour")?.value;
        const mPart = parts.find((p) => p.type === "minute")?.value;
        const parsedH = Number.parseInt(hPart ?? "", 10);
        const parsedM = Number.parseInt(mPart ?? "", 10);
        if (Number.isFinite(parsedH) && Number.isFinite(parsedM)) {
          hour = parsedH === 24 ? 0 : parsedH;
          minute = parsedM;
        } else {
          hour = date.getHours();
          minute = date.getMinutes();
        }
      } catch {
        hour = date.getHours();
        minute = date.getMinutes();
      }
    } else {
      hour = date.getHours();
      minute = date.getMinutes();
    }

    const [startH, startM] = startStr.split(":").map(Number);
    const [endH, endM] = endStr.split(":").map(Number);
    const currentMinutes = hour * 60 + minute;
    const startMinutes = (startH ?? 23) * 60 + (startM ?? 58);
    const endMinutes = (endH ?? 8) * 60 + (endM ?? 0);

    if (startMinutes === endMinutes) return false;
    if (startMinutes < endMinutes) {
      return currentMinutes >= startMinutes && currentMinutes < endMinutes;
    }
    return currentMinutes >= startMinutes || currentMinutes < endMinutes;
  } catch {
    return false;
  }
}
