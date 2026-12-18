// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { UserPreferences } from "@repo/types";
import { ApiClientError } from "@shared/api/client";
import * as sharedClient from "@shared/api/client";
import * as settingsClient from "../api/client";
import { SettingsView } from "./settings-view";

let mockSearch = "section=general";
const searchListeners = new Set<() => void>();
const notifySearchListeners = () => {
  for (const fn of searchListeners) fn();
};
const mockPush = vi.fn((url: string) => {
  const qIndex = url.indexOf("?");
  mockSearch = qIndex >= 0 ? url.slice(qIndex + 1) : "";
  notifySearchListeners();
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => "/settings",
  useSearchParams: () => {
    const [, forceUpdate] = React.useReducer((c: number) => c + 1, 0);
    React.useEffect(() => {
      searchListeners.add(forceUpdate);
      return () => {
        searchListeners.delete(forceUpdate);
      };
    }, []);
    return new URLSearchParams(mockSearch);
  },
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const mockSetTheme = vi.fn();
vi.mock("@shared/lib/theme-provider", () => ({
  useTheme: () => ({
    theme: "light" as const,
    resolvedTheme: "light" as const,
    setTheme: mockSetTheme,
  }),
}));

vi.mock("@features/timeline", () => ({
  CategoriesRulesManager: () => (
    <div data-testid="timeline-rules-manager-mock">Timeline rules manager</div>
  ),
}));

function makePrefs(overrides: Partial<UserPreferences> = {}): UserPreferences {
  return {
    id: "pref-1",
    userId: "user-1",
    revision: 3,
    timezone: "Asia/Kolkata",
    dayBoundary: "04:00",
    quietHoursEnabled: true,
    quietHoursStart: "23:58",
    quietHoursEnd: "08:00",
    suppressCheckInsDuringFocus: true,
    createdAt: "2026-12-17T08:00:00.000Z",
    updatedAt: "2026-12-17T08:00:00.000Z",
    ...overrides,
  };
}

function renderSettings(initialSearch = "section=general") {
  mockSearch = initialSearch;
  mockPush.mockClear();
  mockSetTheme.mockClear();
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return {
    client,
    ...render(
      <QueryClientProvider client={client}>
        <SettingsView />
      </QueryClientProvider>,
    ),
  };
}

describe("SettingsView", () => {
  let currentServerPrefs: UserPreferences;

  beforeEach(() => {
    vi.restoreAllMocks();
    currentServerPrefs = makePrefs();
    vi.spyOn(settingsClient, "getUserPreferences").mockImplementation(async () => currentServerPrefs);
    vi.spyOn(settingsClient, "updateUserPreferences").mockImplementation(async (patch) => {
      currentServerPrefs = makePrefs({
        ...currentServerPrefs,
        ...patch,
        revision: (currentServerPrefs.revision ?? 1) + 1,
      });
      return currentServerPrefs;
    });
    vi.spyOn(settingsClient, "getAuthDevices").mockResolvedValue({
      desktopDevices: [
        {
          id: "desk-1",
          name: "Workstation-A",
          hostname: "workstation-a",
          platform: "win32",
          osVersion: "Windows 11",
          lastActiveAt: new Date().toISOString(),
          createdAt: "2026-12-01T00:00:00.000Z",
        },
      ],
      browserInstallations: [
        {
          id: "br-1",
          name: "Chrome extension",
          browser: "Chrome",
          version: "0.4.2",
          lastSeenAt: new Date().toISOString(),
          lastActiveAt: new Date().toISOString(),
          createdAt: "2026-12-01T00:00:00.000Z",
        },
      ],
    });
    vi.spyOn(settingsClient, "getAIStatus").mockResolvedValue({
      configured: false,
      ready: false,
      provider: null,
      model: null,
    });
    vi.spyOn(sharedClient, "getAuthMe").mockResolvedValue({
      authenticated: true,
      user: {
        id: "user-12345678",
        displayName: null,
        avatarUrl: null,
        createdAt: "2026-12-01T00:00:00.000Z",
      },
      providers: [],
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("supports deep linking, unknown fallback, and preserves unrelated query params on section changes", async () => {
    const { rerender, client } = renderSettings("section=classification&tab=extra");
    expect(await screen.findByTestId("timeline-rules-manager-mock")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Notifications" }));
    expect(mockPush).toHaveBeenCalledWith("/settings?section=notifications&tab=extra", {
      scroll: false,
    });

    // Unknown section falls back cleanly to General without crashing
    mockSearch = "section=nonexistent";
    rerender(
      <QueryClientProvider client={client}>
        <SettingsView />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("heading", { name: "Your day" })).toBeDefined();
  });

  it("withholds saved schedule controls when initial preferences fetch fails and recovers on Retry", async () => {
    const getSpy = vi
      .spyOn(settingsClient, "getUserPreferences")
      .mockRejectedValueOnce(new Error("Server unreachable"))
      .mockResolvedValueOnce(makePrefs({ dayBoundary: "04:00" }));

    renderSettings("section=general");

    expect(
      await screen.findByText("Couldn't load your saved schedule preferences"),
    ).toBeDefined();
    expect(screen.queryByLabelText("Start a new day at")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(getSpy).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByLabelText("Start a new day at")).toBeDefined();
  });

  it("supports minute-precision day boundary, rollover preview, local-only theme, and failed save retry", async () => {
    const updateSpy = vi
      .spyOn(settingsClient, "updateUserPreferences")
      .mockImplementationOnce(async (patch) => {
        currentServerPrefs = makePrefs({ ...currentServerPrefs, ...patch, revision: 4 });
        return currentServerPrefs;
      })
      .mockRejectedValueOnce(new Error("Write timed out"))
      .mockImplementationOnce(async (patch) => {
        currentServerPrefs = makePrefs({ ...currentServerPrefs, ...patch, revision: 5 });
        return currentServerPrefs;
      });

    renderSettings("section=general");

    const boundaryInput = (await screen.findByLabelText(
      "Start a new day at",
    )) as HTMLInputElement;
    expect(boundaryInput.value).toBe("04:00");
    expect(screen.getByTestId("settings-rollover-preview").textContent).toContain("04:00 AM");

    // Change to 04:15 (minute precision)
    fireEvent.change(boundaryInput, { target: { value: "04:15" } });
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({ dayBoundary: "04:15", revision: 3 }),
      );
    });
    expect(screen.getByTestId("settings-rollover-preview").textContent).toContain("04:15 AM");

    // Failed change to 05:00 restores 04:15 display and renders Retry CTA
    fireEvent.change(boundaryInput, { target: { value: "05:00" } });
    expect(await screen.findByText("Couldn't save the new day start.")).toBeDefined();
    expect(boundaryInput.value).toBe("04:15");
    expect(screen.getByText(/Your saved time is still 04:15 AM\. Retry to apply 05:00 AM\./)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledTimes(3);
    });

    // Theme changes browser locally without touching /api/user/preferences
    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    expect(mockSetTheme).toHaveBeenCalledWith("dark");
    expect(updateSpy).toHaveBeenCalledTimes(3);
  });

  it("canonicalizes legacy Asia/Calcutta, rejects invalid zones, and sends revision", async () => {
    const updateSpy = vi
      .spyOn(settingsClient, "updateUserPreferences")
      .mockResolvedValue(makePrefs({ timezone: "Asia/Kolkata", revision: 4 }));

    renderSettings("section=general");

    const trigger = await screen.findByRole("button", { name: /Time zone/i });
    fireEvent.click(trigger);

    const search = screen.getByLabelText("Search time zone");
    fireEvent.change(search, { target: { value: "Mars/Olympus" } });
    fireEvent.keyDown(search, { key: "Enter" });
    expect(
      await screen.findByText("Unknown time zone. Choose Automatic or a valid IANA time zone."),
    ).toBeDefined();
    expect(updateSpy).not.toHaveBeenCalled();

    fireEvent.change(search, { target: { value: "Asia/Calcutta" } });
    fireEvent.keyDown(search, { key: "Enter" });
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({ timezone: "Asia/Kolkata", revision: 3 }),
      );
    });
  });

  it("recovers cleanly from 409 revision conflict with server currentPreferences", async () => {
    const serverCurrent = makePrefs({ dayBoundary: "06:00", revision: 8 });
    vi.spyOn(settingsClient, "updateUserPreferences").mockRejectedValueOnce(
      new ApiClientError("Preferences were updated elsewhere.", 409, {
        currentPreferences: serverCurrent,
      }),
    );

    renderSettings("section=general");

    const boundaryInput = (await screen.findByLabelText(
      "Start a new day at",
    )) as HTMLInputElement;
    fireEvent.change(boundaryInput, { target: { value: "05:00" } });

    expect(
      await screen.findByText("Settings changed in another tab or device."),
    ).toBeDefined();
    await waitFor(() => {
      expect(boundaryInput.value).toBe("06:00");
    });
  });

  it("Notifications: saves quiet endpoints atomically, preserves disabled 23:58 window, and blocks equal enabled times", async () => {
    const updateSpy = vi
      .spyOn(settingsClient, "updateUserPreferences")
      .mockImplementation(async (patch) => makePrefs({ ...patch, revision: 4 }));

    renderSettings("section=notifications");

    const quietSwitch = await screen.findByRole("switch", { name: "Quiet hours" });
    const startInput = screen.getByLabelText("Quiet hours start") as HTMLInputElement;
    const endInput = screen.getByLabelText("Quiet hours end") as HTMLInputElement;

    expect(startInput.value).toBe("23:58");
    expect(endInput.value).toBe("08:00");

    // Equal start/end while enabled blocks save with validation alert
    fireEvent.change(startInput, { target: { value: "08:00" } });
    expect(
      await screen.findByText("Quiet hours start and end times cannot be the same when enabled."),
    ).toBeDefined();
    expect(updateSpy).not.toHaveBeenCalled();

    // Valid atomic update sends BOTH quietHoursStart and quietHoursEnd together
    fireEvent.change(startInput, { target: { value: "23:58" } });
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          quietHoursStart: "23:58",
          quietHoursEnd: "08:00",
        }),
      );
    });

    // Toggling quiet hours off preserves values and omits window overwrite
    fireEvent.click(quietSwitch);
    await waitFor(() => {
      expect(updateSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ quietHoursEnabled: false }),
      );
    });
  });

  it("Privacy: marks Private window exclusion Unverified and separates streaming cancelable Activity export from Account export", async () => {
    vi.spyOn(settingsClient, "triggerBlobDownload").mockImplementation(() => {});
    vi.spyOn(settingsClient, "downloadTelemetryExport").mockImplementation(
      ({ signal } = {}) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );

    renderSettings("section=privacy");

    expect(await screen.findByText("Unverified")).toBeDefined();
    expect(screen.queryByText(/local\.duckdb/i)).toBeNull();
    expect(screen.getByText(/data\/analytics\.duckdb/)).toBeDefined();

    // Open Activity export review panel, start & cancel via AbortController
    const reviewButtons = screen.getAllByRole("button", { name: "Review export" });
    fireEvent.click(reviewButtons[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Download activity" }));

    const cancelBtn = await screen.findByRole("button", { name: "Cancel export" });
    fireEvent.click(cancelBtn);

    expect(await screen.findByText("Activity export cancelled.")).toBeDefined();
  });

  it("Account: loads neutral fallback, clears caches on sign out keeping browser theme, and Shortcuts filters <kbd> entries", async () => {
    window.localStorage.setItem("theme", "dark");
    window.localStorage.setItem("phix:focus-task-id", "t-99");

    const { client } = renderSettings("section=account");
    const clearSpy = vi.spyOn(client, "clear");

    expect(await screen.findByText("Signed in as Account")).toBeDefined();
    expect(screen.queryByText("Prateek")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Sign out & clear caches" }));
    await waitFor(() => {
      expect(clearSpy).toHaveBeenCalled();
    });
    expect(window.localStorage.getItem("theme")).toBe("dark");
    expect(window.localStorage.getItem("phix:focus-task-id")).toBeNull();

    // Check Shortcuts search + AI honest disclosure
    fireEvent.click(screen.getByRole("button", { name: "Shortcuts" }));
    const searchInput = await screen.findByLabelText("Search keyboard shortcuts");
    fireEvent.change(searchInput, { target: { value: "task search" } });
    expect(screen.getByText("Focus task search")).toBeDefined();
    expect(screen.queryByText("Toggle block detail")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "AI and insights" }));
    expect(
      await screen.findByText(/receives only your active conversation transcript/i),
    ).toBeDefined();
    expect(screen.queryByRole("switch")).toBeNull();
  });
});
