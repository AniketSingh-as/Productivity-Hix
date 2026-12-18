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
import * as settingsClient from "@features/settings/api/client";
import { DevicesView } from "./devices-view";

vi.mock("@features/timeline", () => ({
  useLiveTelemetry: () => ({
    connected: false,
    secondsAgo: null,
    activeApp: null,
    activeDomain: null,
    activeTabTitle: null,
    windowTitle: null,
    eventCount: 0,
    recentEvents: [],
  }),
  syncActivity: vi.fn(),
}));

describe("DevicesView", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("displays verified paired devices from /api/auth/devices without fake host/domain/version strings and allows revoke", async () => {
    vi.spyOn(settingsClient, "getAuthDevices").mockResolvedValue({
      desktopDevices: [
        {
          id: "desk-1",
          name: "My-Workstation",
          hostname: "workstation",
          platform: "win32",
          osVersion: "Windows 11",
          lastActiveAt: "2026-12-17T12:00:00.000Z",
          createdAt: "2026-12-01T00:00:00.000Z",
        },
      ],
      browserInstallations: [
        {
          id: "br-1",
          name: "Chrome extension",
          browser: "Chrome",
          version: "0.4.2",
          lastSeenAt: "2026-12-17T12:01:00.000Z",
          lastActiveAt: "2026-12-17T12:01:00.000Z",
          createdAt: "2026-12-01T00:00:00.000Z",
        },
      ],
    });
    const revokeSpy = vi
      .spyOn(settingsClient, "revokeDevice")
      .mockResolvedValue({ revoked: true, kind: "desktop", id: "desk-1" });

    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <DevicesView />
      </QueryClientProvider>,
    );

    expect(await screen.findByText(/My-Workstation/)).toBeDefined();
    expect(screen.getByText(/Chrome extension/)).toBeDefined();
    expect(screen.queryByText("chatgpt.com")).toBeNull();
    expect(screen.queryByText("STREAMING")).toBeNull();
    expect(screen.queryByText("Desktop Agent v0.2.0")).toBeNull();

    const revokeButtons = screen.getAllByRole("button", { name: "Revoke" });
    fireEvent.click(revokeButtons[0]!);
    await waitFor(() => {
      expect(revokeSpy).toHaveBeenCalledWith("desktop", "desk-1");
    });
  });
});
