"use client";

import { useRef, useState, type ReactNode } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowLeft, ArrowRight, GripVertical, MoreHorizontal, Plus, RotateCcw } from "lucide-react";
import type { Task, TaskPriority } from "@repo/types";
import type { BoardColumnId, BoardColumnDef } from "@features/tasks/lib/board";
import { FloatingMenu } from "../floating-menu";
import { formatPlannedDuration } from "../planned-focus-picker";
import { TaskBoardCard } from "./task-board-card";

export interface BoardColumnProps {
  column: BoardColumnDef;
  columnIndex: number;
  columnCount: number;
  isCustomColumnOrder?: boolean;
  isDropTarget?: boolean;
  tasks: Task[];
  targetDate: string;
  selectedTaskId?: string | null;
  disabled?: boolean;
  isWorkspaceEmpty?: boolean;
  activeSessionTaskId?: string | null;
  onOpenTask?: (task: Task) => void;
  onToggleDone?: (task: Task) => void;
  onStartFocus?: (task: Task) => void;
  onMoveToColumn?: (task: Task, targetColumn: BoardColumnId) => void;
  onSetPriority?: (task: Task, priority: TaskPriority) => void;
  onSetDuration?: (task: Task, minutes: number | null) => void;
  onDeleteTask?: (task: Task) => void;
  onStartAddForColumn?: (columnId: BoardColumnId) => void;
  onMoveColumnStep?: (columnId: BoardColumnId, delta: -1 | 1) => void;
  onMoveColumnEdge?: (columnId: BoardColumnId, edge: "first" | "last") => void;
  onResetColumnOrder?: () => void;
  inlineComposer?: ReactNode;
  footerNote?: ReactNode;
}

export function BoardColumn({
  column,
  columnIndex,
  columnCount,
  isCustomColumnOrder = false,
  isDropTarget = false,
  tasks,
  targetDate,
  selectedTaskId,
  disabled = false,
  isWorkspaceEmpty = false,
  activeSessionTaskId,
  onOpenTask,
  onToggleDone,
  onStartFocus,
  onMoveToColumn,
  onSetPriority,
  onSetDuration,
  onDeleteTask,
  onStartAddForColumn,
  onMoveColumnStep,
  onMoveColumnEdge,
  onResetColumnOrder,
  inlineComposer,
  footerNote,
}: BoardColumnProps) {
  const [colMenuOpen, setColMenuOpen] = useState(false);
  const colMenuBtnRef = useRef<HTMLButtonElement>(null);

  const {
    attributes: colDragAttrs,
    listeners: colDragListeners,
    setNodeRef: setColSortRef,
    transform: colTransform,
    transition: colTransition,
    isDragging: isColDragging,
  } = useSortable({
    id: `col:${column.id}`,
    disabled,
    data: { type: "column-sort", columnId: column.id },
  });

  const { setNodeRef, isOver } = useDroppable({
    id: `column:${column.id}`,
    disabled: !column.droppable || disabled,
    data: { type: "column", columnId: column.id },
  });

  const showDropHint = column.droppable && (isOver || isDropTarget);
  const isToday = column.id === "today";
  const totalPlannedMinutes = tasks.reduce(
    (sum, t) => sum + (t.plannedDurationMinutes && t.plannedDurationMinutes > 0 ? t.plannedDurationMinutes : 0),
    0
  );

  return (
    <section
      ref={setColSortRef}
      style={{
        transform: colTransform ? CSS.Transform.toString(colTransform) : undefined,
        transition: colTransition,
      }}
      aria-label={`${column.title} column, ${tasks.length} ${tasks.length === 1 ? "task" : "tasks"}`}
      className={`group/col flex flex-col rounded-[12px] p-3 transition-colors duration-150 ${
        isToday
          ? "min-w-[300px] lg:min-w-[320px] flex-[1.45]"
          : "min-w-[216px] flex-1"
      } ${
        isColDragging
          ? "opacity-60 ring-1 ring-tasks-accent"
          : showDropHint
            ? "bg-tasks-selected ring-1 ring-tasks-accent"
            : isToday
              ? "bg-tasks-today"
              : "bg-transparent"
      }`}
    >
      {/* Lane Header (draggable grip + position controls + quick add) */}
      <header
        title={column.tooltip}
        className={`relative min-h-7 flex items-center justify-between gap-2 px-0.5 ${
          isWorkspaceEmpty ? "" : "mb-2"
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            {...colDragListeners}
            {...colDragAttrs}
            aria-label={`Drag ${column.title} lane`}
            title={`Drag to reorder ${column.title} column`}
            className="opacity-0 group-hover/col:opacity-100 focus-visible:opacity-100 -ml-1 p-0.5 rounded text-tasks-muted hover:text-tasks-accent cursor-grab active:cursor-grabbing transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
          >
            <GripVertical size={13} aria-hidden="true" />
          </button>
          <h2
            className={`text-[15px] leading-[22px] font-semibold truncate ${
              isToday ? "text-tasks-accent" : "text-tasks-text"
            }`}
          >
            {column.title}
          </h2>
          <span className="text-[14px] font-medium tabular-nums text-tasks-muted">
            {tasks.length}
          </span>
          {totalPlannedMinutes > 0 && (
            <span
              className="text-[12px] font-mono tabular-nums text-tasks-muted/85 whitespace-nowrap"
              title={`${formatPlannedDuration(totalPlannedMinutes)} planned`}
            >
              · {formatPlannedDuration(totalPlannedMinutes)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {(onMoveColumnStep || onMoveColumnEdge) && (
            <div className="relative">
              <button
                ref={colMenuBtnRef}
                type="button"
                onClick={() => setColMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={colMenuOpen}
                aria-label={`${column.title} lane options`}
                title="Reorder column"
                className={`h-7 w-7 inline-flex items-center justify-center rounded-md text-tasks-muted hover:text-tasks-accent hover:bg-tasks-selected transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
                  colMenuOpen
                    ? "opacity-100"
                    : "opacity-0 group-hover/col:opacity-100 focus-visible:opacity-100"
                }`}
              >
                <MoreHorizontal size={15} aria-hidden="true" />
              </button>

              <FloatingMenu
                open={colMenuOpen}
                anchorRef={colMenuBtnRef}
                onClose={() => setColMenuOpen(false)}
                align="right"
                preferAbove
                estimatedHeight={220}
              >
                <div
                  role="menu"
                  aria-label={`Move ${column.title} lane`}
                  className="w-44 rounded-[10px] border border-tasks-accent/35 bg-tasks-card shadow-[0_12px_32px_rgba(0,0,0,0.45)] py-1 text-[12px]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    disabled={columnIndex === 0}
                    onClick={() => {
                      setColMenuOpen(false);
                      onMoveColumnStep?.(column.id, -1);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-tasks-text hover:bg-tasks-card-hover disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowLeft size={13} />
                    <span>Move left</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={columnIndex === columnCount - 1}
                    onClick={() => {
                      setColMenuOpen(false);
                      onMoveColumnStep?.(column.id, 1);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-tasks-text hover:bg-tasks-card-hover disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowRight size={13} />
                    <span>Move right</span>
                  </button>
                  {onMoveColumnEdge && columnIndex > 0 && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setColMenuOpen(false);
                        onMoveColumnEdge(column.id, "first");
                      }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-tasks-text hover:bg-tasks-card-hover cursor-pointer"
                    >
                      <span>Move to first</span>
                    </button>
                  )}
                  {onMoveColumnEdge && columnIndex < columnCount - 1 && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setColMenuOpen(false);
                        onMoveColumnEdge(column.id, "last");
                      }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-tasks-text hover:bg-tasks-card-hover cursor-pointer"
                    >
                      <span>Move to end</span>
                    </button>
                  )}
                  {isCustomColumnOrder && onResetColumnOrder && (
                    <>
                      <div className="my-1 border-t border-tasks-divider" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setColMenuOpen(false);
                          onResetColumnOrder();
                        }}
                        className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-tasks-muted hover:text-tasks-text hover:bg-tasks-card-hover cursor-pointer"
                      >
                        <RotateCcw size={12} />
                        <span>Reset lane order</span>
                      </button>
                    </>
                  )}
                </div>
              </FloatingMenu>
            </div>
          )}

          {(column.id === "today" || column.id === "upcoming") && onStartAddForColumn && (
            <button
              type="button"
              onClick={() => onStartAddForColumn(column.id)}
              aria-label={`Add a task to ${column.title}`}
              title={`Add to ${column.title}`}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-tasks-muted hover:text-tasks-accent hover:bg-tasks-selected transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
            >
              <Plus size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </header>

      {/* Drop target + cards + inline lane composer */}
      {(!isWorkspaceEmpty || Boolean(inlineComposer)) && (
        <div
          ref={setNodeRef}
          aria-disabled={!column.droppable || undefined}
          className={`flex-1 flex flex-col gap-2.5 min-h-[104px] rounded-[10px] ${
            showDropHint ? "outline-none" : ""
          }`}
        >
          {!isWorkspaceEmpty && (
            <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
              {tasks.length === 0 ? (
                <div className="py-5 px-2 text-center">
                  <span className="text-[13px] text-tasks-muted">
                    {showDropHint ? "Drop here" : column.emptyHint}
                  </span>
                </div>
              ) : (
                tasks.map((task) => (
                  <SortableBoardCard
                    key={task.id}
                    task={task}
                    column={column}
                    targetDate={targetDate}
                    selected={selectedTaskId === task.id}
                    activeSessionTaskId={activeSessionTaskId}
                    onOpen={onOpenTask}
                    onToggleDone={onToggleDone}
                    onStartFocus={onStartFocus}
                    onMoveToColumn={onMoveToColumn}
                    onSetPriority={onSetPriority}
                    onSetDuration={onSetDuration}
                    onDelete={onDeleteTask}
                  />
                ))
              )}
            </SortableContext>
          )}

          {showDropHint && tasks.length > 0 && (
            <div className="rounded-[8px] border border-dashed border-tasks-accent/60 bg-tasks-selected/40 py-2 px-3 text-center text-[12px] font-medium text-tasks-accent">
              Drop to move to {column.title}
            </div>
          )}

          {inlineComposer}

          {!isWorkspaceEmpty && isToday && !inlineComposer && onStartAddForColumn && (
            <button
              type="button"
              onClick={() => onStartAddForColumn("today")}
              className="mt-0.5 w-full inline-flex items-center gap-1.5 px-2 py-1.5 text-[13px] font-medium text-tasks-muted hover:text-tasks-text hover:bg-tasks-selected/60 transition-colors cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent"
            >
              <Plus size={15} aria-hidden="true" />
              <span>Add a task</span>
            </button>
          )}
        </div>
      )}

      {!isWorkspaceEmpty && footerNote && <div className="pt-2 px-1">{footerNote}</div>}
    </section>
  );
}

function SortableBoardCard({
  task,
  column,
  targetDate,
  selected,
  activeSessionTaskId,
  onOpen,
  onToggleDone,
  onStartFocus,
  onMoveToColumn,
  onSetPriority,
  onSetDuration,
  onDelete,
}: {
  task: Task;
  column: BoardColumnDef;
  targetDate: string;
  selected?: boolean;
  activeSessionTaskId?: string | null;
  onOpen?: (task: Task) => void;
  onToggleDone?: (task: Task) => void;
  onStartFocus?: (task: Task) => void;
  onMoveToColumn?: (task: Task, targetColumn: BoardColumnId) => void;
  onSetPriority?: (task: Task, priority: TaskPriority) => void;
  onSetDuration?: (task: Task, minutes: number | null) => void;
  onDelete?: (task: Task) => void;
}) {
  const isDone = task.status === "done";
  const { attributes, listeners, setNodeRef, isDragging } = useSortable({
    id: task.id,
    disabled: isDone,
    data: { type: "task", columnId: column.id },
  });

  return (
    <div ref={setNodeRef} className="group">
      <TaskBoardCard
        task={task}
        columnId={column.id}
        targetDate={targetDate}
        selected={selected}
        activeSessionTaskId={activeSessionTaskId}
        isDragging={isDragging}
        dragHandleProps={isDone ? undefined : { ...listeners, ...attributes }}
        onOpen={onOpen}
        onToggleDone={onToggleDone}
        onStartFocus={onStartFocus}
        onMoveToColumn={onMoveToColumn}
        onSetPriority={onSetPriority}
        onSetDuration={onSetDuration}
        onDelete={onDelete}
      />
    </div>
  );
}
