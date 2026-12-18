"use client";

import React, { useMemo, useState } from "react";
import { Search } from "lucide-react";

interface ShortcutItem {
  id: string;
  keys: string[];
  action: string;
  scope: string;
  platform: string;
}

const VERIFIED_SHORTCUTS: readonly ShortcutItem[] = [
  {
    id: "tasks-search",
    keys: ["/"],
    action: "Focus task search",
    scope: "Tasks",
    platform: "All platforms",
  },
  {
    id: "capture-submit",
    keys: ["Enter"],
    action: "Save inline task capture or send AI chat message",
    scope: "Home, Today, AI",
    platform: "All platforms",
  },
  {
    id: "ai-newline",
    keys: ["Shift", "Enter"],
    action: "Insert a new line in AI composer",
    scope: "AI",
    platform: "All platforms",
  },
  {
    id: "global-escape",
    keys: ["Esc"],
    action: "Close open drawer/modal, menu, or clear active capture",
    scope: "Everywhere",
    platform: "All platforms",
  },
];

export function ShortcutsSection() {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return VERIFIED_SHORTCUTS;
    return VERIFIED_SHORTCUTS.filter(
      (s) =>
        s.action.toLowerCase().includes(q) ||
        s.scope.toLowerCase().includes(q) ||
        s.platform.toLowerCase().includes(q) ||
        s.keys.some((k) => k.toLowerCase().includes(q)),
    );
  }, [query]);

  return (
    <div className="space-y-6">
      <section aria-labelledby="settings-shortcuts-heading" className="space-y-4">
        <div className="pb-3 border-b border-border-subtle space-y-1">
          <h2
            id="settings-shortcuts-heading"
            className="text-[20px] font-semibold tracking-tight text-text-primary"
          >
            Shortcuts
          </h2>
          <p className="text-[13px] text-text-secondary">
            Only keyboard bindings verified against active view handlers are listed here. Shortcuts never trigger while typing inside inputs.
          </p>
        </div>

        <div className="flex items-center gap-2 h-10 px-3 rounded-[8px] border border-border-default bg-bg-card focus-within:border-[var(--accent-default)]">
          <Search className="w-4 h-4 text-text-muted shrink-0" aria-hidden="true" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by action, page scope, or key"
            aria-label="Search keyboard shortcuts"
            className="w-full bg-transparent text-[13px] text-text-primary placeholder:text-text-muted focus:outline-none"
          />
        </div>

        {filtered.length === 0 ? (
          <p className="py-4 text-[13px] text-text-secondary">
            No verified shortcuts match &ldquo;{query.trim()}&rdquo;.
          </p>
        ) : (
          <div className="divide-y divide-border-subtle border-b border-border-subtle">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-[13px]"
              >
                <div className="space-y-0.5">
                  <div className="text-[15px] font-medium text-text-primary">
                    {item.action}
                  </div>
                  <div className="text-text-secondary">
                    {item.scope} · {item.platform}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {item.keys.map((keyLabel, idx) => (
                    <React.Fragment key={`${item.id}-${keyLabel}`}>
                      {idx > 0 && <span className="text-text-muted text-[12px]">+</span>}
                      <kbd className="font-mono text-[12px] px-2 py-0.5 rounded-[6px] border border-border-default bg-bg-card text-text-primary">
                        {keyLabel}
                      </kbd>
                    </React.Fragment>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
