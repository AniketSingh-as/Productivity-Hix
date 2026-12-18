import type { GoalColorRole } from "./today-plan";

export interface GoalPaletteClasses {
  dot: string;
  blockBg: string;
  blockBar: string;
  blockInk: string;
  badge: string;
}

export const GOAL_PALETTE_CLASSES: Record<GoalColorRole, GoalPaletteClasses> = {
  violet: {
    dot: "bg-today-goal-violet-ink",
    blockBg: "bg-today-goal-violet-bg",
    blockBar: "bg-today-goal-violet-ink",
    blockInk: "text-today-goal-violet-ink",
    badge: "bg-today-goal-violet-bg text-today-goal-violet-ink",
  },
  blue: {
    dot: "bg-today-goal-blue-ink",
    blockBg: "bg-today-goal-blue-bg",
    blockBar: "bg-today-goal-blue-ink",
    blockInk: "text-today-goal-blue-ink",
    badge: "bg-today-goal-blue-bg text-today-goal-blue-ink",
  },
  teal: {
    dot: "bg-today-goal-teal-ink",
    blockBg: "bg-today-goal-teal-bg",
    blockBar: "bg-today-goal-teal-ink",
    blockInk: "text-today-goal-teal-ink",
    badge: "bg-today-goal-teal-bg text-today-goal-teal-ink",
  },
  other: {
    dot: "bg-today-goal-other-ink",
    blockBg: "bg-today-goal-other-bg",
    blockBar: "bg-today-goal-other-ink",
    blockInk: "text-today-goal-other-ink",
    badge: "bg-today-goal-other-bg text-today-goal-other-ink",
  },
};
