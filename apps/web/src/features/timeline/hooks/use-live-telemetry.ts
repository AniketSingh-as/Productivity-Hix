"use client";

import { useEffect, useState, useRef } from "react";
import { getBrowserDevUserId, getWebSocketBaseUrl } from "@shared/api/client";

const SENSITIVE_TITLE_PATTERNS: RegExp[] = [
  /incognito/i,
  /inprivate/i,
  /private browsing/i,
  /\bpassword\b/i,
  /\bpasswd\b/i,
  /\botp\b/i,
  /2fa/i,
  /\bsecret\b/i,
  /\btoken\b/i,
  /banking/i,
];

function redactLiveTitle(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (SENSITIVE_TITLE_PATTERNS.some((p) => p.test(trimmed))) {
    return "Title hidden for privacy";
  }
  return trimmed;
}

export interface LiveTelemetryState {
  connected: boolean;
  activeApp: string | null;
  windowTitle: string | null;
  isAfk: boolean;
  activeDomain: string | null;
  activeTabTitle: string | null;
  lastSyncTime: Date | null;
  eventCount: number;
  recentEvents: Array<{
    id: string;
    source: string;
    type: string;
    title: string;
    timestamp: string;
    raw?: unknown;
  }>;
  secondsAgo: number | null;
}

export function useLiveTelemetry(options?: { trackSecondsAgo?: boolean }) {
  const trackSecondsAgo = options?.trackSecondsAgo ?? true;
  const [state, setState] = useState<Omit<LiveTelemetryState, "secondsAgo">>({
    connected: false,
    activeApp: null,
    windowTitle: null,
    isAfk: false,
    activeDomain: null,
    activeTabTitle: null,
    lastSyncTime: null,
    eventCount: 0,
    recentEvents: [],
  });

  const [secondsAgo, setSecondsAgo] = useState<number | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const retryDelayRef = useRef<number>(3000);

  useEffect(() => {
    if (!trackSecondsAgo || !state.lastSyncTime) return;
    const timer = setInterval(() => {
      if (state.lastSyncTime) {
        const diff = Math.floor((Date.now() - state.lastSyncTime.getTime()) / 1000);
        setSecondsAgo(diff);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [state.lastSyncTime, trackSecondsAgo]);

  useEffect(() => {
    let unmounted = false;

    function connect() {
      const wsUrl = getWebSocketBaseUrl();
      const devUserId = getBrowserDevUserId();
      const url = devUserId ? `${wsUrl}?userId=${encodeURIComponent(devUserId)}` : wsUrl;

      try {
        const ws = new WebSocket(url);
        wsRef.current = ws;

        ws.onopen = () => {
          if (unmounted) return;
          retryDelayRef.current = 3000;
          setState((prev) => ({ ...prev, connected: true }));
        };

        ws.onmessage = (event) => {
          if (unmounted) return;
          try {
            const msg = JSON.parse(event.data);
            if ((msg.type === "telemetry:event" || msg.type === "telemetry_event") && msg.event) {
              const ev = msg.event;
              const d = ev.data || {};
              const urlOrSanitized = d.sanitizedUrl || d.url || "";
              const isIdleEnvelope =
                ev.eventType === "browser_idle" ||
                ev.eventType === "afk" ||
                (d.domain === "browser" && typeof d.idleState === "string");

              const computedAfk =
                d.idleState === "idle" ||
                d.status === "afk" ||
                d.state === "afk" ||
                d.isAfk === true;

              if (isIdleEnvelope) {
                setState((prev) => ({
                  ...prev,
                  connected: true,
                  isAfk: computedAfk,
                  lastSyncTime: new Date(),
                }));
                return;
              }

              const source =
                ev.source || (urlOrSanitized || d.domain ? "browser" : "desktop");
              const isBrowser =
                source === "browser" ||
                source === "extension" ||
                Boolean(urlOrSanitized || (d.domain && d.domain !== "browser"));
              const resolvedApp = d.application || d.app || d.appName || null;
              const rawTitle = d.pageTitle || d.windowTitle || d.title || null;
              const resolvedTitle = redactLiveTitle(rawTitle);
              const rawDomain =
                d.domain && d.domain !== "browser"
                  ? d.domain
                  : urlOrSanitized
                    ? extractDomain(urlOrSanitized)
                    : null;

              setState((prev) => {
                const recent = [
                  {
                    id: ev.eventId || ev.id || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                    source,
                    type: isBrowser ? "url" : "app",
                    title: isBrowser
                      ? resolvedTitle || rawDomain || "Browser tab"
                      : resolvedApp || resolvedTitle || "Application",
                    timestamp: ev.timestamp || new Date().toISOString(),
                    raw: undefined,
                  },
                  ...prev.recentEvents.slice(0, 19),
                ];

                return {
                  ...prev,
                  connected: true,
                  activeApp: !isBrowser ? (resolvedApp ?? prev.activeApp) : prev.activeApp,
                  windowTitle: !isBrowser ? (resolvedTitle ?? prev.windowTitle) : prev.windowTitle,
                  activeDomain: isBrowser ? (rawDomain ?? prev.activeDomain) : prev.activeDomain,
                  activeTabTitle: isBrowser
                    ? (resolvedTitle ?? prev.activeTabTitle)
                    : prev.activeTabTitle,
                  isAfk: computedAfk,
                  lastSyncTime: new Date(),
                  eventCount: prev.eventCount + 1,
                  recentEvents: recent,
                };
              });
            } else if (msg.type === "connected") {
              setState((prev) => ({ ...prev, connected: true }));
            }
          } catch {}
        };

        ws.onclose = (ev) => {
          if (unmounted) return;
          setState((prev) => ({ ...prev, connected: false }));
          if (ev.code === 1008) return;
          const delay = retryDelayRef.current;
          retryDelayRef.current = Math.min(30_000, delay * 2);
          reconnectTimeoutRef.current = setTimeout(connect, delay);
        };

        ws.onerror = () => {
          try {
            ws.close();
          } catch {}
        };
      } catch {
        if (!unmounted) {
          const delay = retryDelayRef.current;
          retryDelayRef.current = Math.min(30_000, delay * 2);
          reconnectTimeoutRef.current = setTimeout(connect, delay);
        }
      }
    }

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimeoutRef.current) clearTimeout(reconnectTimeoutRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, []);

  return {
    ...state,
    secondsAgo,
  };
}

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
