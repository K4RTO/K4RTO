"use client";

import { useLayoutEffect, useRef, useState } from "react";

import { useT } from "@/contexts/SystemContext";
import { createPortal } from "react-dom";

export interface MenuItem {
  label?: string;
  action?: () => void;
  shortcut?: string;
  disabled?: boolean;
  reason?: string;
  children?: MenuItem[];
  separator?: boolean;
}

interface ContextMenuProps {
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
}

export function moveMenuFocus(e: React.KeyboardEvent<HTMLDivElement>) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
  e.stopPropagation();
  e.preventDefault();
  const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled"));
  const index = buttons.findIndex(b => b === document.activeElement);
  const next = e.key === "Home" ? 0 : e.key === "End" ? buttons.length - 1 :
    (index + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
  buttons[next]?.focus();
}

export function ContextMenu({ x, y, items, onClose }: ContextMenuProps) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  // A long press can synthesize a click on the newly mounted item under the finger.
  const pressed = useRef<HTMLButtonElement | null>(null);
  const [branch,enter]=useState<MenuItem|null>(null);
  const entries=branch?.children?[{label:"‹  "+branch.label,action:()=>enter(null)},...branch.children]:items;

  useLayoutEffect(() => {
    const menu = ref.current!;
    function place() {
      menu.style.left = Math.max(12, Math.min(x, innerWidth - menu.offsetWidth - 12)) + "px";
      menu.style.top = Math.max(36, Math.min(y, innerHeight - menu.offsetHeight - 12)) + "px";
    }
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [x, y, items,branch]);

  useLayoutEffect(() => {
    const menu = ref.current!;
    menu.querySelector<HTMLButtonElement>("button:enabled")?.focus({ preventScroll: true });
  }, [branch]);

  useLayoutEffect(() => {
    const menu = ref.current!;
    function outside(e: MouseEvent) {
      if (!menu.contains(e.target as Node)) onClose();
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      if(e.key==="ArrowLeft")enter(null);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [onClose]);

  // Mount outside transformed Dock and window ancestors so x/y remain viewport coordinates.
  return createPortal(
    <div
      role="menu"
      ref={ref}
      onKeyDown={moveMenuFocus}
      className="system-popover menu-list fixed z-[99999] min-w-[220px] select-none"
      onContextMenu={e => { e.preventDefault(); e.stopPropagation(); }}
    >
      {entries.map((item, i) => item.separator ? (
        <div key={i} className="my-1 mx-3 h-px bg-white/15" />
      ) : (
        <button
          key={i}
          type="button"
          role="menuitem"
          onPointerDown={e => { pressed.current = e.currentTarget; }}
          onPointerCancel={() => { pressed.current = null; }}
          aria-haspopup={item.children?"menu":undefined}
          onKeyDown={e=>{if(item.children&&e.key==="ArrowRight")enter(item);}}
          title={item.disabled || (!item.action&&!item.children) ? item.reason ?? t("menu.notAvailable") : undefined}
          disabled={!!item.disabled || (!item.action&&!item.children)}
          onClick={e => {
            e.stopPropagation();
            const startedHere = pressed.current === e.currentTarget;
            pressed.current = null;
            if (e.detail > 0 && !startedHere) return;
            if(item.children){enter(item);return;}
            if(branch && i===0){enter(null);return;}
            item.action?.();
            onClose();
          }}
        >
          <span>{item.label}</span>
          {item.children && <span>›</span>}
          {item.shortcut && <span className="text-xs opacity-70 ml-5">{item.shortcut}</span>}
        </button>
      ))}
    </div>,
    document.body
  );
}
