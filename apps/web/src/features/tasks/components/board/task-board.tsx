"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import type { Task, WorkSession } from "@repo/types";
import {
  BOARD_COLUMNS,
  BOARD_COLUMN_ORDER_STORAGE_KEY,
  DEFAULT_BOARD_COLUMN_ORDER,
  boardScopeForTask,
  groupTasksForBoard,
  moveBoardColumnToPosition,
  movePatchForTaskToColumn,
  normalizeBoardColumnOrder,
  orderedBoardColumns,
  reorderBoardColumns,
  validateBoardMove,
  type BoardColumnId,
} from "@features/tasks/lib/board";
import {
  useDeleteTaskMutation,
  useTaskBoardMoveMutation,
  useUpdateTaskMutation,
} from "@features/tasks/api/mutations";
import { BoardColumn } from "./board-column";
import { BoardCardShell } from "./task-board-card";
import { ScheduleDayPicker } from "./schedule-day-picker";
import { TaskComposer } from "../task-composer";

export interface TaskBoardProps {
  tasks: Task[];
  sessions: WorkSession[];
  targetDate: string;
  todayGoalIds: Set<string>;
  selectedTaskId?: string | null;
  disabled?: boolean;
  isWorkspaceEmpty?: boolean;
  addingLane?: BoardColumnId | null;
  onStartAddForLane?: (columnId: BoardColumnId) => void;
  onCloseAddLane?: () => void;
  onOpenTask: (task: Task) => void;
  onToggleDone?: (task: Task) => void;
  onStartFocus?: (task: Task) => void;
  onOpenHistory?: () => void;
}

export function TaskBoard({
  tasks,
  sessions,
  targetDate,
  todayGoalIds,
  selectedTaskId,
  disabled = false,
  isWorkspaceEmpty = false,
  addingLane = null,
  onStartAddForLane,
  onCloseAddLane,
  onOpenTask,
  onToggleDone,
  onStartFocus,
  onOpenHistory,
}: TaskBoardProps) {
  const [dragTaskId, setDragTaskId] = useState<string | null>(null);
  const [overColumnId, setOverColumnId] = useState<BoardColumnId | null>(null);
  const [pendingPickTaskId, setPendingPickTaskId] = useState<string | null>(null);
  const [doneExpanded, setDoneExpanded] = useState(false);
  const [moveBlockedReason, setMoveBlockedReason] = useState<string | null>(null);
  const [columnOrder, setColumnOrder] = useState<BoardColumnId[]>(DEFAULT_BOARD_COLUMN_ORDER);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(BOARD_COLUMN_ORDER_STORAGE_KEY);
      if (saved) {
        setColumnOrder(normalizeBoardColumnOrder(JSON.parse(saved)));
      }
    } catch {}
  }, []);

  const persistColumnOrder = (next: BoardColumnId[]) => {
    const normalized = normalizeBoardColumnOrder(next);
    setColumnOrder(normalized);
    try {
      window.localStorage.setItem(BOARD_COLUMN_ORDER_STORAGE_KEY, JSON.stringify(normalized));
    } catch {}
  };

  const orderedColumns = useMemo(() => orderedBoardColumns(columnOrder), [columnOrder]);
  const isCustomColumnOrder = useMemo(
    () =>
      orderedColumns.some((col, index) => col.id !== DEFAULT_BOARD_COLUMN_ORDER[index]),
    [orderedColumns]
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const grouped = useMemo(
    () => groupTasksForBoard(tasks, targetDate, todayGoalIds),
    [tasks, targetDate, todayGoalIds]
  );

  const tasksById = useMemo(() => {
    const map = new Map<string, Task>();
    for (const t of tasks) map.set(t.id, t);
    return map;
  }, [tasks]);

  const moveMutation = useTaskBoardMoveMutation();
  const updateTaskMutation = useUpdateTaskMutation();
  const deleteTaskMutation = useDeleteTaskMutation();

  const activeSession = sessions.find((s) => !s.endedAt);
  const activeSessionTaskId = activeSession?.taskId ?? null;

  const executeMoveToColumn = (task: Task, targetColumn: BoardColumnId) => {
    setMoveBlockedReason(null);
    const columnDef = BOARD_COLUMNS.find((c) => c.id === targetColumn);
    if (!columnDef?.droppable) {
      const invalid = validateBoardMove(task, targetColumn, targetDate, todayGoalIds);
      if (!invalid.allowed) setMoveBlockedReason(invalid.reason);
      return;
    }

    if (boardScopeForTask(task, targetDate, todayGoalIds) === targetColumn) return;

    const validation = validateBoardMove(task, targetColumn, targetDate, todayGoalIds);
    if (!validation.allowed) {
      setMoveBlockedReason(validation.reason);
      return;
    }

    const move = movePatchForTaskToColumn(task, targetColumn, targetDate);
    if (move.kind === "pick-day") {
      setPendingPickTaskId(task.id);
      return;
    }
    if (Object.keys(move.input).length === 0) return;
    moveMutation.mutate({ id: task.id, input: move.input });
  };

  const collisionDetection: CollisionDetection = useCallback((args) => {
    const activeType = args.active.data.current?.type;
    if (activeType === "column-sort") {
      const columnContainers = args.droppableContainers.filter(
        (c) => c.data.current?.type === "column-sort"
      );
      return closestCorners({ ...args, droppableContainers: columnContainers });
    }
    const taskContainers = args.droppableContainers.filter((c) => {
      const data = c.data.current as { type?: string; columnId?: BoardColumnId } | undefined;
      if (data?.type === "column") return true;
      if (
        data?.type === "task" &&
        data.columnId &&
        data.columnId !== "overdue" &&
        data.columnId !== "done"
      ) {
        return true;
      }
      return false;
    });
    const pointerHits = pointerWithin({ ...args, droppableContainers: taskContainers });
    if (pointerHits.length > 0) return pointerHits;
    return closestCorners({ ...args, droppableContainers: taskContainers });
  }, []);

  const handleDragStart = (event: DragStartEvent) => {
    setMoveBlockedReason(null);
    setOverColumnId(null);
    const activeData = event.active.data.current as { type?: string } | undefined;
    if (activeData?.type === "column-sort") {
      setDragTaskId(null);
      return;
    }
    setDragTaskId(String(event.active.id));
  };

  const handleDragOver = (event: DragOverEvent) => {
    const activeData = event.active.data.current as { type?: string } | undefined;
    if (activeData?.type === "column-sort") {
      setOverColumnId(null);
      return;
    }
    const overData = event.over?.data.current as { columnId?: BoardColumnId } | undefined;
    setOverColumnId(overData?.columnId ?? null);
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setDragTaskId(null);
    setOverColumnId(null);
    if (!over) return;

    const activeData = active.data.current as
      | { type?: "column-sort" | "task"; columnId?: BoardColumnId }
      | undefined;
    const overData = over.data.current as
      | { type?: "column" | "column-sort" | "task"; columnId?: BoardColumnId }
      | undefined;

    if (activeData?.type === "column-sort" && activeData.columnId) {
      const targetColumnId = overData?.columnId;
      if (targetColumnId && targetColumnId !== activeData.columnId) {
        persistColumnOrder(
          reorderBoardColumns(columnOrder, activeData.columnId, targetColumnId)
        );
      }
      return;
    }

    const task = tasksById.get(String(active.id));
    if (!task) return;

    const targetColumn = overData?.columnId;
    if (!targetColumn) return;

    executeMoveToColumn(task, targetColumn);
  };

  const pendingPickTask = pendingPickTaskId ? tasksById.get(pendingPickTaskId) ?? null : null;
  const dragTask = dragTaskId ? tasksById.get(dragTaskId) ?? null : null;

  const doneTotal = grouped.done.length;
  const doneShown = doneExpanded ? grouped.done : grouped.done.slice(0, 8);

  return (
    <div className="space-y-4 min-w-0">
      {moveBlockedReason && (
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-[10px] border border-tasks-late/40 bg-tasks-late/10 text-[13px] text-tasks-late flex items-center justify-between gap-2"
        >
          <span>{moveBlockedReason}</span>
          <button
            type="button"
            onClick={() => setMoveBlockedReason(null)}
            className="text-[12px] font-medium underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {moveMutation.isError && (
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-[10px] border border-tasks-late/40 bg-tasks-late/10 text-[13px] text-tasks-late flex items-center justify-between gap-2"
        >
          <span>
            Move failed — restored previous card placement.{" "}
            {moveMutation.error instanceof Error ? moveMutation.error.message : ""}
          </span>
          <button
            type="button"
            onClick={() => moveMutation.reset()}
            className="text-[12px] font-medium underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={() => {
          setDragTaskId(null);
          setOverColumnId(null);
        }}
      >
        {/* Horizontal scroll isolated strictly inside board container; Sunsama-style 1px vertical column dividers */}
        <SortableContext
          items={orderedColumns.map((c) => `col:${c.id}`)}
          strategy={horizontalListSortingStrategy}
        >
          <div className="flex items-stretch overflow-x-auto pb-4 min-w-0">
            {orderedColumns.map((columnDef, columnIndex) => {
              const isDoneCol = columnDef.id === "done";
              const colTasks = isDoneCol ? doneShown : grouped[columnDef.id];
              const isAddingHere = addingLane === columnDef.id;
              const defaultMode =
                columnDef.id === "today"
                  ? "today"
                  : columnDef.id === "upcoming"
                  ? "custom"
                  : "backlog";

              const inlineComposer = isAddingHere ? (
                <div className="pt-1">
                  <TaskComposer
                    variant="inline"
                    compact
                    autoFocus
                    defaultScheduleMode={defaultMode}
                    onSuccess={onCloseAddLane}
                    onCancel={onCloseAddLane}
                  />
                </div>
              ) : undefined;

              const footerNote =
                isDoneCol && doneTotal > 0 ? (
                  <div className="flex items-center justify-between gap-2 text-[12px] text-tasks-muted">
                    <span>
                      {doneTotal > doneShown.length
                        ? `Recent ${doneShown.length} of ${doneTotal}`
                        : `${doneTotal} completed`}
                    </span>
                    <div className="flex items-center gap-2.5">
                      {doneTotal > 8 && !doneExpanded && (
                        <button
                          type="button"
                          onClick={() => setDoneExpanded(true)}
                          className="hover:text-tasks-text cursor-pointer"
                        >
                          Show all
                        </button>
                      )}
                      {onOpenHistory && (
                        <button
                          type="button"
                          onClick={onOpenHistory}
                          className="hover:text-tasks-text cursor-pointer"
                        >
                          History
                        </button>
                      )}
                    </div>
                  </div>
                ) : undefined;

              return (
                <Fragment key={columnDef.id}>
                  <BoardColumn
                    column={columnDef}
                    columnIndex={columnIndex}
                    columnCount={orderedColumns.length}
                    isCustomColumnOrder={isCustomColumnOrder}
                    isDropTarget={Boolean(
                      dragTask &&
                        overColumnId === columnDef.id &&
                        columnDef.droppable &&
                        boardScopeForTask(dragTask, targetDate, todayGoalIds) !== columnDef.id
                    )}
                    tasks={colTasks}
                    targetDate={targetDate}
                    selectedTaskId={selectedTaskId}
                    disabled={disabled}
                    isWorkspaceEmpty={isWorkspaceEmpty}
                    activeSessionTaskId={activeSessionTaskId}
                    onOpenTask={onOpenTask}
                    onToggleDone={onToggleDone}
                    onStartFocus={onStartFocus}
                    onMoveToColumn={executeMoveToColumn}
                    onSetPriority={(task, priority) =>
                      updateTaskMutation.mutate({ id: task.id, input: { priority } })
                    }
                    onSetDuration={(task, plannedDurationMinutes) =>
                      updateTaskMutation.mutate({
                        id: task.id,
                        input: { plannedDurationMinutes },
                      })
                    }
                    onDeleteTask={(task) => deleteTaskMutation.mutate(task.id)}
                    onStartAddForColumn={onStartAddForLane}
                    onMoveColumnStep={(id, delta) =>
                      persistColumnOrder(
                        moveBoardColumnToPosition(columnOrder, id, columnIndex + delta)
                      )
                    }
                    onMoveColumnEdge={(id, edge) =>
                      persistColumnOrder(
                        moveBoardColumnToPosition(
                          columnOrder,
                          id,
                          edge === "first" ? 0 : orderedColumns.length - 1
                        )
                      )
                    }
                    onResetColumnOrder={() => persistColumnOrder(DEFAULT_BOARD_COLUMN_ORDER)}
                    inlineComposer={inlineComposer}
                    footerNote={footerNote}
                  />
                  {columnIndex < orderedColumns.length - 1 && (
                    <div
                      aria-hidden="true"
                      className="hidden sm:block w-px bg-tasks-divider/75 mx-2.5 my-1 shrink-0"
                    />
                  )}
                </Fragment>
              );
            })}
          </div>
        </SortableContext>

        <DragOverlay dropAnimation={{ duration: 150, easing: "cubic-bezier(0.2, 0, 0.4, 1)" }}>
          {dragTask ? (
            <div className="w-[246px]">
              <BoardCardShell
                task={dragTask}
                columnId={boardScopeForTask(dragTask, targetDate, todayGoalIds) ?? "backlog"}
                targetDate={targetDate}
                activeSessionTaskId={activeSessionTaskId}
                overlay
              />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {pendingPickTask && (
        <ScheduleDayPicker
          isOpen
          taskTitle={pendingPickTask.title}
          targetDate={targetDate}
          onPick={(dateKey) => {
            const check = validateBoardMove(
              pendingPickTask,
              "upcoming",
              targetDate,
              todayGoalIds,
              dateKey
            );
            if (!check.allowed) {
              setMoveBlockedReason(check.reason);
              setPendingPickTaskId(null);
              return;
            }
            moveMutation.mutate({ id: pendingPickTask.id, input: { productiveDate: dateKey } });
            setPendingPickTaskId(null);
          }}
          onCancel={() => setPendingPickTaskId(null)}
        />
      )}
    </div>
  );
}
