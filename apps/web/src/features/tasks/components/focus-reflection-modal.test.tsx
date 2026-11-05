// @vitest-environment jsdom
import { test, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { FocusReflectionModal } from "./focus-reflection-modal";

vi.mock("@features/sessions/api/client", () => ({
  createCheckIn: vi.fn().mockResolvedValue({ id: "ci_1" }),
  deliverPromptEvent: vi.fn().mockResolvedValue({ id: "p1", type: "SESSION_DEBRIEF" }),
  resolvePromptEvent: vi.fn().mockResolvedValue({ id: "p1", resolution: "SKIPPED" }),
}));

vi.mock("@features/sessions/api/queries", () => ({
  sessionQueries: { all: () => ["s"] },
}));

vi.mock("../api/queries", () => ({
  taskQueries: { lists: () => ["t"], details: () => ["td"] },
}));

vi.mock("@features/analytics", () => ({
  analyticsQueries: { all: () => ["a"] },
}));

import { createCheckIn, deliverPromptEvent, resolvePromptEvent } from "@features/sessions/api/client";

function withProviders(ui: ReactNode) {
  const client = new QueryClient();
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const session = {
  id: "ws_1",
  taskId: "t1",
  taskTitle: "Ship Task 4",
  durationSeconds: 1800,
};

test("delivers a SESSION_DEBRIEF prompt on open", () => {
  withProviders(
    <FocusReflectionModal isOpen onClose={() => {}} session={session} />,
  );
  expect(deliverPromptEvent).toHaveBeenCalledWith({ type: "SESSION_DEBRIEF", refId: "ws_1" });
});

test("no pre-selected answers: submit disabled until the user answers something", () => {
  withProviders(
    <FocusReflectionModal isOpen onClose={() => {}} session={session} />,
  );
  const submit = screen.getByRole("button", { name: /complete reflection/i }) as HTMLButtonElement;
  expect(submit.disabled).toBe(true);

  // Every answer button starts unpressed (no machine-picked default).
  const assessments = screen.getAllByRole("button", { name: /flow|progress|distracted|blocked/i });
  for (const b of assessments) expect(b.getAttribute("aria-pressed")).not.toBe("true");

  // Answering one question unlocks the save.
  fireEvent.click(screen.getByRole("button", { name: /deep flow/i }));
  expect(submit.disabled).toBe(false);
});

test("submit sends only what was selected, correlated with the delivered prompt", async () => {
  withProviders(
    <FocusReflectionModal isOpen onClose={() => {}} session={session} />,
  );
  // Let the delivered prompt's id land before interacting: the modal always
  // shows before data, and the user takes longer to answer than a tick.
  await waitFor(() => expect(deliverPromptEvent).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: /deep flow/i }));
  const submit = screen.getByRole("button", { name: /complete reflection/i });
  fireEvent.click(submit);

  await expect(createCheckIn).toHaveBeenCalledWith(
    expect.objectContaining({
      workSessionId: "ws_1",
      taskId: "t1",
      eventType: "FOCUS_DEBRIEF",
      activityAssessment: "deep_focus",
      energy: null,
      promptEventId: "p1",
      source: "web_focus_ended",
      questionVersion: "v1",
    }),
  );
  const first = vi.mocked(createCheckIn).mock.calls[0][0];
  expect(first).not.toHaveProperty("intent");
  expect(first).not.toHaveProperty("progress");
  expect(first).not.toHaveProperty("productive");
  expect(first).not.toHaveProperty("alignment");
});

test("skip resolves the delivered prompt as SKIPPED and closes (no check-in)", async () => {
  const onClose = vi.fn();
  withProviders(<FocusReflectionModal isOpen onClose={onClose} session={session} />);
  await waitFor(() => expect(deliverPromptEvent).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("button", { name: /skip/i }));
  await expect(resolvePromptEvent).toHaveBeenCalledWith("p1", { resolution: "SKIPPED" });
  expect(createCheckIn).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalled();
});
