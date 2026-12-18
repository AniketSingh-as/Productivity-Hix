// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import type { Task } from "@repo/types";
import { TaskBoard } from "./task-board";

const moveMutate = vi.fn();
const updateMutate = vi.fn();
const deleteMutate = vi.fn();

vi.mock("@features/tasks/api/mutations", () => ({
  useTaskBoardMoveMutation: () => ({
    mutate: moveMutate,
    isError: false,
    error: null,
    reset: vi.fn(),
  }),
  useUpdateTaskMutation: () => ({
    mutate: updateMutate,
    isPending: false,
  }),
  useDeleteTaskMutation: () => ({
    mutate: deleteMutate,
    isPending: false,
  }),
}));

vi.mock("@features/today/api/queries", () => ({
  useTodayPlan: () => ({ data: null }),
}));

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "t-1",
    userId: "u-1",
    title: "Write architecture doc",
    description: null,
    status: "todo",
    priority: "none",
    plannedDurationMinutes: 30,
    actualDurationSeconds: 0,
    productiveDate: "2026-12-17",
    dueAt: null,
    plannedStart: null,
    goalId: null,
    goalTitle: null,
    hasActiveSession: false,
    completedAt: null,
    createdAt: "2026-12-17T08:00:00.000Z",
    updatedAt: "2026-12-17T08:00:00.000Z",
    ...overrides,
  };
}

describe("TaskBoard", () => {
  beforeEach(() => {
    moveMutate.mockReset();
    updateMutate.mockReset();
    deleteMutate.mockReset();
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it("displays Sunsama-style total planned duration in column headers", () => {
    const tasks: Task[] = [
      makeTask({ id: "t-1", title: "Task A", plannedDurationMinutes: 30, productiveDate: "2026-12-17" }),
      makeTask({ id: "t-2", title: "Task B", plannedDurationMinutes: 60, productiveDate: "2026-12-17" }),
      makeTask({ id: "t-3", title: "Backlog item", plannedDurationMinutes: 45, productiveDate: null }),
    ];

    render(
      <TaskBoard
        tasks={tasks}
        sessions={[]}
        targetDate="2026-12-17"
        todayGoalIds={new Set()}
        onOpenTask={vi.fn()}
      />
    );

    const todayCol = screen.getByLabelText("Today column, 2 tasks");
    expect(todayCol.textContent).toContain("1h 30m");

    const backlogCol = screen.getByLabelText("Backlog column, 1 task");
    expect(backlogCol.textContent).toContain("45m");
  });

  it("allows updating planned focus duration from a board card overflow menu", () => {
    const task = makeTask({
      id: "t-1",
      title: "Review PR",
      plannedDurationMinutes: 30,
      productiveDate: "2026-12-17",
    });

    render(
      <TaskBoard
        tasks={[task]}
        sessions={[]}
        targetDate="2026-12-17"
        todayGoalIds={new Set()}
        onOpenTask={vi.fn()}
      />
    );

    fireEvent.click(screen.getByLabelText("Actions for Review PR"));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "1h" }));

    expect(updateMutate).toHaveBeenCalledWith({
      id: "t-1",
      input: { plannedDurationMinutes: 60 },
    });
  });
});
