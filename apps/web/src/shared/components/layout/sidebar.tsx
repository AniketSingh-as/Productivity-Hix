"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { getAuthMe } from "@shared/api/client";
import {
  Compass,
  Calendar,
  Clock,
  CheckSquare,
  Timer,
  BookOpen,
  RotateCcw,
  LineChart,
  Network,
  Laptop,
  Settings,
  Sparkles,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { useSidebar } from "@shared/lib/sidebar-context";

interface NavGroup {
  title: string;
  items: Array<{
    href: string;
    label: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
    badge?: string;
    isLiveDevice?: boolean;
  }>;
}

const navGroups: NavGroup[] = [
  {
    title: "MAIN",
    items: [
      { href: "/", label: "Home", icon: Compass },
      { href: "/today", label: "Today", icon: Calendar },
      { href: "/ai", label: "AI", icon: Sparkles },
    ],
  },
  {
    title: "WORK",
    items: [
      { href: "/tasks", label: "Tasks", icon: CheckSquare },
      { href: "/sessions", label: "Sessions", icon: Timer },
    ],
  },
  {
    title: "LEARNING",
    items: [
      { href: "/learning", label: "Learning", icon: BookOpen },
      { href: "/review", label: "Review", icon: RotateCcw },
    ],
  },
  {
    title: "UNDERSTAND",
    items: [
      { href: "/timeline", label: "Timeline", icon: Clock },
      { href: "/insights", label: "Insights", icon: LineChart },
      { href: "/patterns", label: "Patterns", icon: Network },
    ],
  },
  {
    title: "SYSTEM",
    items: [
      { href: "/devices", label: "Devices", icon: Laptop },
    ],
  },
];

export function Sidebar({ isMobile = false }: { isMobile?: boolean }) {
  const pathname = usePathname();
  const { isCollapsed, toggleSidebar, setIsMobileOpen } = useSidebar();
  const meQuery = useQuery({
    queryKey: ["auth", "me"] as const,
    queryFn: getAuthMe,
    staleTime: 60_000,
    retry: 0,
  });

  const displayName = meQuery.data?.user?.displayName?.trim() || "Account";
  const initialLetter = displayName.slice(0, 1).toUpperCase() || "A";
  const workspaceSubtitle = meQuery.data?.authenticated ? "Connected workspace" : "Workspace";

  const effectiveCollapsed = isMobile ? false : isCollapsed;
  const isSettingsActive = pathname === "/settings" || pathname.startsWith("/settings/");

  return (
    <aside
      className={`${
        effectiveCollapsed ? "w-16" : "w-[240px]"
      } border-r border-tasks-divider bg-tasks-sidebar flex flex-col h-screen sticky top-0 shrink-0 select-none z-20 transition-[width] duration-200 ease-in-out`}
      aria-label="Application Navigation"
    >
      {/* Brand Header: Standardized h-14 to align with top bar divider */}
      <div className={`h-14 flex items-center border-b border-tasks-divider/60 shrink-0 ${effectiveCollapsed ? 'justify-center' : 'justify-between px-3.5'}`}>
        {effectiveCollapsed && !isMobile ? (
          /* Collapsed identity + hover expand affordance. The expand button
             overlays the same icon box on hover/focus only: no layout shift,
             keyboard-focusable real button, home navigation preserved. */
          <div className="group relative h-6 w-6">
            <Link
              href="/"
              className="flex h-full w-full items-center justify-center rounded-[var(--radius-sm)] overflow-hidden transition-transform group-hover:scale-105 group-focus-within:scale-105"
              title="ProductiveHix"
              aria-label="ProductiveHix home"
            >
              <img
                src="/icon.png"
                alt=""
                className="w-5 h-5 rounded-[var(--radius-sm)] object-contain transition-opacity group-hover:opacity-0 group-focus-within:opacity-0"
              />
            </Link>
            <button
              type="button"
              onClick={toggleSidebar}
              className="absolute inset-0 flex items-center justify-center rounded-[var(--radius-sm)] text-text-tertiary opacity-0 pointer-events-none transition-opacity hover:text-text-primary hover:bg-bg-secondary group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto focus-visible:opacity-100 focus-visible:pointer-events-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-default cursor-pointer"
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen size={16} />
            </button>
          </div>
        ) : (
          <Link
            href="/"
            className="flex items-center gap-2.5 group overflow-hidden"
            title="ProductiveHix"
          >
            <div className="h-6 w-6 rounded-[var(--radius-sm)] overflow-hidden flex items-center justify-center shrink-0 transition-transform group-hover:scale-105">
              <img
                src="/icon.png"
                alt="ProductiveHix"
                className="w-5 h-5 rounded-[var(--radius-sm)] object-contain"
              />
            </div>
            {!effectiveCollapsed && (
              <span className="text-sm font-semibold tracking-tight text-tasks-text truncate">
                ProductiveHix
              </span>
            )}
          </Link>
        )}
        {!isMobile && !effectiveCollapsed && (
          <button
            type="button"
            onClick={toggleSidebar}
            className="p-1.5 rounded-md text-tasks-muted hover:text-tasks-text hover:bg-tasks-selected/50 transition-colors cursor-pointer"
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            <PanelLeftClose size={16} />
          </button>
        )}
      </div>

      {/* Navigation Groups */}
      <nav
        className={`flex-1 ${effectiveCollapsed ? "px-2" : "px-2.5"} py-3 space-y-4 overflow-y-auto overflow-x-hidden`}
        aria-label="Main Navigation"
      >
        {navGroups.map((group) => (
          <div key={group.title} className="space-y-0.5">
            {!effectiveCollapsed && (
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-tasks-muted/80 truncate">
                {group.title}
              </div>
            )}
            {group.items.map((item) => {
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
              const Icon = item.icon;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={effectiveCollapsed ? item.label : undefined}
                  onClick={() => {
                    if (isMobile) setIsMobileOpen(false);
                  }}
                  className={`group relative flex items-center ${
                    effectiveCollapsed ? "justify-center px-2 py-2" : "justify-between px-2.5 py-1.5"
                  } rounded-[var(--radius-md)] text-[13px] font-medium transition-colors ${
                    isActive
                      ? "bg-tasks-selected text-tasks-text"
                      : "text-tasks-muted hover:bg-tasks-today/80 hover:text-tasks-text"
                  }`}
                >
                  {/* Left accent indicator */}
                  {isActive && (
                    <div className="absolute left-0 top-1/2 -translate-y-1/2 h-3.5 w-[2px] rounded-r-full bg-tasks-accent" />
                  )}

                  <div className={`flex items-center ${effectiveCollapsed ? "justify-center" : "gap-2.5"} truncate`}>
                    <Icon
                      size={15}
                      className={`shrink-0 transition-colors ${
                        isActive
                          ? "text-tasks-accent"
                          : "text-tasks-muted group-hover:text-tasks-text"
                      }`}
                    />
                    {!effectiveCollapsed && <span className="truncate">{item.label}</span>}
                  </div>

                  {!effectiveCollapsed && item.badge ? (
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-[var(--radius-sm)] bg-tasks-selected text-tasks-accent border border-tasks-accent/25">
                      {item.badge}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom Profile / Quick Status */}
      <div className={`${effectiveCollapsed ? "p-2" : "p-3"} border-t border-tasks-divider/60 bg-tasks-sidebar shrink-0`}>
        {effectiveCollapsed ? (
          <div className="flex flex-col items-center gap-2">
            <div
              className="h-7 w-7 rounded-full bg-tasks-selected border border-tasks-edge flex items-center justify-center text-[11px] font-semibold text-tasks-text"
              title={displayName}
            >
              {initialLetter}
            </div>
            <Link
              href="/settings"
              onClick={() => {
                if (isMobile) setIsMobileOpen(false);
              }}
              className={`transition-colors p-1.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
                isSettingsActive
                  ? "bg-tasks-selected text-tasks-accent"
                  : "text-tasks-muted hover:bg-tasks-today/80 hover:text-tasks-text"
              }`}
              title="Settings"
              aria-label="Settings"
            >
              <Settings size={14} />
            </Link>
          </div>
        ) : (
          <div className="flex items-center justify-between px-1.5 py-1">
            <div className="flex items-center gap-2 min-w-0">
              <div className="h-6 w-6 rounded-full bg-tasks-selected border border-tasks-edge flex items-center justify-center text-[11px] font-semibold text-tasks-text shrink-0">
                {initialLetter}
              </div>
              <div className="flex flex-col leading-tight min-w-0">
                <span className="text-xs font-medium text-tasks-text truncate">{displayName}</span>
                <span className="text-[10px] text-tasks-muted truncate">{workspaceSubtitle}</span>
              </div>
            </div>
            <Link
              href="/settings"
              onClick={() => {
                if (isMobile) setIsMobileOpen(false);
              }}
              className={`transition-colors p-1.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tasks-accent ${
                isSettingsActive
                  ? "bg-tasks-selected text-tasks-accent"
                  : "text-tasks-muted hover:bg-tasks-today/80 hover:text-tasks-text"
              }`}
              title="Settings"
              aria-label="Settings"
            >
              <Settings size={14} />
            </Link>
          </div>
        )}
      </div>
    </aside>
  );
}
