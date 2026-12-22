/**
 * Generic MenuBar ↔ app event bus.
 *
 * MenuBar dispatches a `CustomEvent("appMenuAction", { detail: { appId, type, payload } })`
 * when a menu item is clicked. The currently-focused app registers a listener via
 * `useAppMenuListener(appId, handler)` and responds to types it understands.
 *
 * Why a global event bus rather than props / context?
 * - MenuBar lives in Desktop; the active app lives inside a Window. Threading
 *   handlers down through WindowManager + ProcessContext + lazy(Suspense) is
 *   noisy and tightly couples MenuBar to every app's interface.
 * - The bus is the same pattern Finder already uses (`finderMenuAction`); this
 *   generalizes it.
 *
 * Naming convention: `type` strings are lowercase verbs (e.g. "new", "save",
 * "find"). Optional `payload` is a flat object.
 *
 * Backwards compat: Finder still dispatches its own `finderMenuAction` event.
 * That code path is preserved; this new bus is additive.
 */

import { useEffect, useRef } from "react";

export const APP_MENU_EVENT = "appMenuAction" as const;

export interface AppMenuActionDetail {
  /** The app this action targets (must match the active app's id, else ignored). */
  appId: string;
  /** Action verb — e.g. "new", "save", "find", "next-page". */
  type: string;
  /** Optional flat payload. */
  payload?: Record<string, unknown>;
}

/**
 * Fire an app-targeted menu action. Call from MenuBar.tsx.
 */
export function dispatchAppMenuAction(
  appId: string,
  type: string,
  payload?: Record<string, unknown>,
): void {
  if (typeof window === "undefined") return;
  const detail: AppMenuActionDetail = { appId, type, payload };
  window.dispatchEvent(new CustomEvent(APP_MENU_EVENT, { detail }));
}

/**
 * React hook to subscribe an app to its menu events.
 *
 * Listener only fires when `detail.appId` matches the passed `appId`.
 * The handler is taken from a closure on every event (so its latest version is
 * always called) — but the effect itself only re-attaches when `appId` changes.
 */
export function useAppMenuListener(
  appId: string,
  handler: (detail: AppMenuActionDetail) => void,
  windowId?: string,
): void {
  // Stable ref so the listener always calls the latest handler without re-attach
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    const onEvent = (e: Event) => {
      const ce = e as CustomEvent<AppMenuActionDetail>;
      if (!ce.detail || ce.detail.appId !== appId) return;
      const front = document.querySelector<HTMLElement>(".window-glass-frame[data-front=true]");
      if (!front || front.dataset.app !== appId || (windowId && front.dataset.windowId !== windowId)) return;
      handlerRef.current(ce.detail);
    };
    window.addEventListener(APP_MENU_EVENT, onEvent);
    return () => window.removeEventListener(APP_MENU_EVENT, onEvent);
  }, [appId, windowId]);
}

// Pointer clicks on the menu bar preserve the active text selection.
export function currentEditor() {
  if (typeof document === "undefined") return null;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || !active.closest(".window-glass-frame[data-front=true]")) return null;
  return active.matches("textarea:enabled, input:not([type]):enabled, input:is([type=text],[type=search]):enabled") ||
    active.isContentEditable ? active : null;
}

export function editingAvailable(command: string) {
  const target = currentEditor();
  if (!target) return false;
  const field = target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement;
  if (command === "selectAll") return true;
  if (command !== "copy" && field && target.readOnly) return false;
  if (command === "paste") return !!navigator.clipboard?.readText;
  if (command === "copy" || command === "cut") {
    return field ? target.selectionStart !== target.selectionEnd : !!window.getSelection()?.toString();
  }
  return document.queryCommandEnabled(command);
}

export async function editSelection(command: string, denied: string) {
  const target = currentEditor();
  if (!target || !editingAvailable(command)) return;
  if (command !== "paste") {
    if (!document.execCommand(command)) window.alert(denied);
    return;
  }
  try {
    const text = await navigator.clipboard.readText();
    if (currentEditor() === target && text && !document.execCommand("insertText", false, text)) window.alert(denied);
  } catch {
    window.alert(denied);
  }
}
