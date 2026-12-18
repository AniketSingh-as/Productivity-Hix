"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

export interface FloatingMenuProps {
  open: boolean;
  anchorRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  align?: "left" | "right";
  preferAbove?: boolean;
  estimatedHeight?: number;
  children: ReactNode;
}

/**
 * Renders interactive popovers/dropdowns into `document.body` using fixed viewport
 * positioning so horizontal-scrolling board columns (`overflow-x-auto`) never clip
 * menus or spawn vertical column scrollbars.
 */
export function FloatingMenu({
  open,
  anchorRef,
  onClose,
  align = "right",
  preferAbove = false,
  estimatedHeight = 260,
  children,
}: FloatingMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left?: number;
    right?: number;
    placeAbove: boolean;
  } | null>(null);

  const updatePosition = () => {
    const anchor = anchorRef.current;
    if (!anchor || typeof window === "undefined") return;
    const rect = anchor.getBoundingClientRect();
    const menuRect = menuRef.current?.getBoundingClientRect();
    const menuHeight = menuRect?.height && menuRect.height > 0 ? menuRect.height : estimatedHeight;
    const menuWidth = menuRect?.width && menuRect.width > 0 ? menuRect.width : 240;

    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const placeAbove = preferAbove
      ? spaceAbove > Math.min(140, menuHeight + 12)
      : spaceBelow < menuHeight + 12 && spaceAbove > spaceBelow;

    const rawTop = placeAbove ? rect.top - 6 : rect.bottom + 6;
    const top = placeAbove
      ? Math.max(menuHeight + 8, rawTop)
      : Math.min(Math.max(8, window.innerHeight - menuHeight - 8), rawTop);

    if (align === "right") {
      const maxRight = Math.max(8, window.innerWidth - menuWidth - 8);
      const right = Math.max(8, Math.min(maxRight, window.innerWidth - rect.right));
      setCoords({ top, right, placeAbove });
    } else {
      const maxLeft = Math.max(8, window.innerWidth - menuWidth - 8);
      const left = Math.max(8, Math.min(maxLeft, rect.left));
      setCoords({ top, left, placeAbove });
    }
  };

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    updatePosition();
    const raf = requestAnimationFrame(() => updatePosition());
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, align, preferAbove]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent | MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };

    const handleScrollOrResize = (e: Event) => {
      const target = e.target as Node | null;
      if (target && menuRef.current?.contains(target)) return;
      updatePosition();
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("resize", handleScrollOrResize);
    window.addEventListener("scroll", handleScrollOrResize, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={menuRef}
      style={{
        position: "fixed",
        zIndex: 90,
        top: coords?.top ?? 0,
        left: coords?.left,
        right: coords?.right,
        transform: coords?.placeAbove ? "translateY(-100%)" : undefined,
        visibility: coords ? "visible" : "hidden",
      }}
    >
      {children}
    </div>,
    document.body
  );
}
