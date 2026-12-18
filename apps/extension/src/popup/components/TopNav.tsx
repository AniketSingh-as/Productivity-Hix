import type { KeyboardEvent } from "react";
import { Brain, MoreHorizontal, Sun, Timer } from "lucide-react";
import type { Tab } from "../lib/today-selector";

export interface TopNavProps {
  tab: Tab;
  onSelectTab: (tab: Tab) => void;
  hasActiveSession?: boolean;
  dueRecallCount?: number;
}

const NAV_ITEMS: ReadonlyArray<{ id: Tab; label: string; Icon: typeof Sun }> = [
  { id: "today", label: "Today", Icon: Sun },
  { id: "focus", label: "Focus", Icon: Timer },
  { id: "review", label: "Review", Icon: Brain },
  { id: "more", label: "More", Icon: MoreHorizontal },
];

export function TopNav({ tab, onSelectTab, hasActiveSession, dueRecallCount = 0 }: TopNavProps) {
  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % NAV_ITEMS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + NAV_ITEMS.length) % NAV_ITEMS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = NAV_ITEMS.length - 1;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      const target = NAV_ITEMS[nextIndex];
      if (target) {
        onSelectTab(target.id);
        const targetEl = event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(
          `button[data-tab="${target.id}"]`,
        );
        targetEl?.focus();
      }
    }
  };

  return (
    <nav className="top-nav" role="tablist" aria-label="Extension navigation">
      {NAV_ITEMS.map(({ id, label, Icon }, idx) => {
        const selected = tab === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            data-tab={id}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            className={selected ? "nav-item selected" : "nav-item"}
            onClick={() => onSelectTab(id)}
            onKeyDown={(event) => handleKeyDown(event, idx)}
          >
            <Icon size={13} aria-hidden="true" />
            <span>{label}</span>
            {id === "focus" && hasActiveSession ? (
              <span
                className="live-dot"
                style={{ color: "var(--success)" }}
                aria-label="Session active"
              />
            ) : null}
            {id === "review" && dueRecallCount > 0 ? (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  fontVariantNumeric: "tabular-nums",
                  color: selected ? "var(--accent-primary)" : "var(--text-muted)",
                }}
                aria-label={`${dueRecallCount} due`}
              >
                {dueRecallCount}
              </span>
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}
