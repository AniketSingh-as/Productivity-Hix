"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Zap, Menu } from "lucide-react";
import { Sidebar } from "./sidebar";
import { useSidebar } from "@shared/lib/sidebar-context";
import { useRealtimeSessionSync } from "@features/sessions";

const titles: Record<string, string> = {
  "/": "Home",
  "/today": "Today",
  "/ai": "AI",
  "/timeline": "Timeline",
  "/tasks": "Tasks",
  "/sessions": "Sessions",
  "/learning": "Learning",
  "/review": "Review",
  "/insights": "Insights",
  "/patterns": "Patterns",
  "/devices": "Devices",
  "/settings": "Settings",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  useRealtimeSessionSync();
  const pathname = usePathname();
  const title = titles[pathname] ?? "ProductiveHix";
  const isAIWorkspace = pathname === "/ai";
  const { isMobileOpen, setIsMobileOpen } = useSidebar();

  return (
    <div className="flex h-screen overflow-hidden bg-bg-default text-text-primary relative">
      {/* Mobile Sidebar Overlay */}
      {isMobileOpen && (
        <div 
          className="fixed inset-0 bg-bg-default/80 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      {/* Mobile Sidebar Drawer */}
      <div 
        className={`fixed inset-y-0 left-0 z-50 transform transition-transform duration-300 ease-in-out lg:hidden ${
          isMobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <Sidebar isMobile />
      </div>

      <div className="hidden lg:block shrink-0">
        <Sidebar />
      </div>

      <main className="min-w-0 flex-1 flex flex-col overflow-hidden">
        {/* Mobile-only header: desktop pages carry their own PageHeader title,
            so the shell bar is hidden on lg+ to avoid a duplicate title row. */}
        <header className="sticky top-0 z-30 h-14 shrink-0 border-b border-border-default bg-bg-card px-4 sm:px-6 lg:hidden">
          <div className="flex h-full w-full items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              {/* Mobile menu trigger */}
              <button
                type="button"
                onClick={() => setIsMobileOpen(true)}
                className="lg:hidden min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-[var(--radius-sm)] text-text-secondary hover:text-text-primary hover:bg-bg-secondary transition-colors cursor-pointer"
                title="Open menu"
                aria-label="Open menu"
              >
                <Menu size={18} />
              </button>

              {/* Mobile brand link */}
              <Link href="/" className="flex items-center gap-2 lg:hidden">
                <span className="grid h-7 w-7 place-items-center rounded-[var(--radius-sm)] border border-accent-default/30 bg-accent-subtle text-accent-default">
                  <Zap size={14} fill="currentColor" />
                </span>
                <span className="text-sm font-semibold tracking-tight">ProductiveHix</span>
              </Link>

              <div className="min-w-0">
                <p className="truncate text-sm font-semibold tracking-tight text-text-primary">{title}</p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2" />
          </div>
        </header>

        <div className={`flex-1 min-w-0 ${isAIWorkspace ? "min-h-0 overflow-hidden" : "overflow-y-auto"}`}>
          <div className={isAIWorkspace ? "h-full" : "min-h-full w-full"}>
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
