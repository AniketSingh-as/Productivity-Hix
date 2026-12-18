"use client";

import type { RefObject } from "react";
import { TaskComposer, type ComposerScheduleMode } from "./task-composer";

interface TaskQuickAddProps {
  onSuccess?: () => void;
  onCancel?: () => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  defaultScheduleMode?: ComposerScheduleMode;
}

export function TaskQuickAdd({
  onSuccess,
  onCancel,
  inputRef,
  defaultScheduleMode = "backlog",
}: TaskQuickAddProps) {
  return (
    <TaskComposer
      variant="inline"
      defaultScheduleMode={defaultScheduleMode}
      inputRef={inputRef}
      onSuccess={onSuccess}
      onCancel={onCancel}
    />
  );
}
