// @vitest-environment jsdom
/**
 * Capture hardening (TM-1) — quick capture never loses typed text on error,
 * defaults honestly to No work date (Backlog) and unestimated unless chosen,
 * and keeps Work Date separate from Deadline.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";
import { TaskQuickAdd } from "./task-quick-add";

const mutate = vi.fn();

vi.mock("../api/mutations", () => ({
  useCreateTaskMutation: () => ({
    mutate,
    isPending: false,
    isError: mutationState.isError,
    error: mutationState.error,
  }),
}));

vi.mock("@features/today/api/queries", () => ({
  useTodayPlan: () => ({ data: null }),
}));

const mutationState: { isError: boolean; error: unknown } = {
  isError: false,
  error: null,
};

describe("TaskQuickAdd (TM-1 capture hardening)", () => {
  beforeEach(() => {
    mutate.mockReset();
    mutationState.isError = false;
    mutationState.error = null;
  });

  afterEach(() => {
    cleanup();
  });

  it("mutation failure keeps the typed title and shows an inline error", () => {
    const view = render(<TaskQuickAdd />);

    const input = screen.getByPlaceholderText("Add a task...");
    fireEvent.change(input, { target: { value: "Ship the integrity plan" } });

    fireEvent.submit(input.closest("form") as HTMLFormElement);
    expect(mutate).toHaveBeenCalledTimes(1);

    act(() => {
      mutationState.isError = true;
      mutationState.error = new Error("Network down");
    });
    view.rerender(<TaskQuickAdd />);

    expect((screen.getByPlaceholderText("Add a task...") as HTMLInputElement).value).toBe(
      "Ship the integrity plan"
    );
    expect(screen.getByRole("alert").textContent).toMatch(/Network down/i);
  });

  it("backlog by default: bare title submit sends null productiveDate and null dueAt", () => {
    render(<TaskQuickAdd />);

    const input = screen.getByPlaceholderText("Add a task...");
    fireEvent.change(input, { target: { value: "Someday idea" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    const payload = mutate.mock.calls[0][0];
    expect(payload.dueAt ?? null).toBeNull();
    expect(payload.productiveDate ?? null).toBeNull();
  });

  it("choosing Today sets productiveDate independently without fabricating dueAt", () => {
    render(<TaskQuickAdd />);

    const input = screen.getByPlaceholderText("Add a task...");
    fireEvent.change(input, { target: { value: "For today" } });

    const scheduleSelect = screen.getByLabelText("Work date");
    fireEvent.change(scheduleSelect, { target: { value: "today" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    const payload = mutate.mock.calls[0][0];
    expect(payload.productiveDate).toBeTypeOf("string");
    expect(payload.dueAt ?? null).toBeNull();
  });

  it("explicitly choosing a deadline sets dueAt independently", () => {
    render(<TaskQuickAdd />);

    const input = screen.getByPlaceholderText("Add a task...");
    fireEvent.change(input, { target: { value: "Tax filing" } });
    fireEvent.click(screen.getByLabelText("More task properties"));

    const deadlineInput = screen.getByLabelText("Deadline");
    fireEvent.change(deadlineInput, { target: { value: "2026-12-20" } });
    fireEvent.submit(input.closest("form") as HTMLFormElement);

    const payload = mutate.mock.calls[0][0];
    expect(payload.productiveDate ?? null).toBeNull();
    expect(payload.dueAt).toContain("2026-12-20");
  });
});
