"use client";

import { ControlCenter } from "./ControlCenter";
import { useProcesses } from "@/contexts/ProcessContext";
import { useWindowManager } from "@/contexts/WindowManagerContext";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useT, useSystem } from "@/contexts/SystemContext";
import { getApp } from "@/apps/registry";
import { ContextMenu, moveMenuFocus } from "@/components/shared/ContextMenu";
import { currentEditor, editingAvailable, editSelection, dispatchAppMenuAction } from "@/lib/menubar/appMenu";

// --- App ID → translation key map ---
const APP_NAME_KEYS: Record<string, string> = {
  finder: "dock.finder",
  safari: "dock.safari",
  notes: "dock.notes",
  textedit: "dock.textedit",
  terminal: "dock.terminal",
  calculator: "dock.calculator",
  calendar: "dock.calendar",
  clock: "dock.clock",
  settings: "dock.settings",
  preview: "dock.preview",
  vscode: "dock.vscode",
  word: "dock.word",
  music: "dock.music",
  game2048: "dock.game2048",
  minesweeper: "dock.minesweeper",
  snake: "dock.snake",
  projects: "dock.projects",
  photos: "dock.photos",
  maps: "dock.maps",
  weather: "dock.weather",
  freeform: "dock.freeform",
  arcade: "dock.arcade",
  tetris: "dock.tetris",
};

// --- Dispatch a custom event to communicate with Finder (legacy bus) ---
// Newer apps should use dispatchAppMenuAction from @/lib/menubar/appMenu instead.
function dispatchFinderAction(type: string, payload?: Record<string, string>) {
  window.dispatchEvent(new CustomEvent("finderMenuAction", { detail: { type, ...payload } }));
}

// ── Per-app menu specs ───────────────────────────────────────────────────
// Each entry describes the items that appear in File / Edit / View / Window
// menus when that app is focused. Clicking an item fires:
//   dispatchAppMenuAction(activeAppId, item.type, item.payload)
// The app's own useAppMenuListener handler decides what each `type` does.
// Items not listed here fall back to the disabled-stub fallback.

type MenuSpecItem =
  | { kind: "sep" }
  | {
      kind: "item";
      /** i18n label key (e.g. "menu.file.newTab") */
      labelKey: string;
      /** action type fed into dispatchAppMenuAction */
      actionType: string;
      shortcut?: string;
      /** Optional payload sent with the action */
      payload?: Record<string, unknown>;
      /** If true, show the item but don't fire (placeholder) */
      disabled?: boolean;
    };

interface AppMenuSpec {
  file?: MenuSpecItem[];
  edit?: MenuSpecItem[];
  view?: MenuSpecItem[];
  window?: MenuSpecItem[];
}

const APP_MENU_SPECS: Record<string, AppMenuSpec> = {
  safari: {
    file: [
      { kind: "item", labelKey: "menu.file.newWindow",       shortcut: "⌘N",   actionType: "new-window" },
      { kind: "item", labelKey: "menu.file.newTab",          shortcut: "⌘T",   actionType: "new-tab" },
      { kind: "item", labelKey: "menu.file.openLocation",    shortcut: "⌘L",   actionType: "focus-address" },
      { kind: "sep" },
      { kind: "item", labelKey: "menu.file.closeTab",        shortcut: "⌘W",   actionType: "close-tab" },
    ],
    edit: [
      { kind: "item", labelKey: "menu.edit.find",            shortcut: "⌘F",   actionType: "find" },
    ],
    view: [
      { kind: "item", labelKey: "menu.view.reload",          shortcut: "⌘R",   actionType: "reload" },
      { kind: "sep" },
      { kind: "item", labelKey: "menu.view.goHome",          shortcut: "⇧⌘H",  actionType: "go-home" },
    ],
  },
  notes: {
    file: [
      { kind: "item", labelKey: "menu.notes.newNote",        shortcut: "⌘N",   actionType: "new-note" },
      { kind: "item", labelKey: "menu.notes.deleteNote",     shortcut: "⌘⌫",   actionType: "delete-note" },
    ],
    edit: [
      { kind: "item", labelKey: "menu.edit.find",            shortcut: "⌘F",   actionType: "find" },
    ],
  },
  textedit: {
    file: [
      { kind: "item", labelKey: "menu.file.new",             shortcut: "⌘N",   actionType: "new" },
      { kind: "item", labelKey: "menu.file.save",            shortcut: "⌘S",   actionType: "save" },
    ],
    edit: [
      { kind: "item", labelKey: "menu.edit.find",            shortcut: "⌘F",   actionType: "find" },
    ],
  },
  terminal: {
    file: [
      { kind: "item", labelKey: "menu.terminal.clearBuffer", shortcut: "⌘K",   actionType: "clear" },
      { kind: "sep" },
      { kind: "item", labelKey: "menu.file.closeWindow",     shortcut: "⌘W",   actionType: "exit" },
    ],
    edit: [
      { kind: "item", labelKey: "menu.edit.copy",            shortcut: "⌘C",   actionType: "copy" },
      { kind: "item", labelKey: "menu.edit.paste",           shortcut: "⌘V",   actionType: "paste" },
    ],
  },
  calculator: {
    view: [
      { kind: "item", labelKey: "menu.calc.basic",           shortcut: "⌘1",   actionType: "view-basic" },
      { kind: "item", labelKey: "menu.calc.scientific",      shortcut: "⌘2",   actionType: "view-scientific" },
      { kind: "item", labelKey: "menu.calc.unit",            shortcut: "⌘3",   actionType: "view-unit" },
    ],
  },
  calendar: {
    file: [
      { kind: "item", labelKey: "menu.calendar.newEvent",    shortcut: "⌘N",   actionType: "new-event" },
    ],
    view: [
      { kind: "item", labelKey: "menu.calendar.day",         shortcut: "⌘1",   actionType: "view-day" },
      { kind: "item", labelKey: "menu.calendar.week",        shortcut: "⌘2",   actionType: "view-week" },
      { kind: "item", labelKey: "menu.calendar.month",       shortcut: "⌘3",   actionType: "view-month" },
      { kind: "item", labelKey: "menu.calendar.year",        shortcut: "⌘4",   actionType: "view-year" },
      { kind: "sep" },
      { kind: "item", labelKey: "menu.calendar.goToToday",   shortcut: "⌘T",   actionType: "go-today" },
    ],
  },
  clock: {
    view: [
      { kind: "item", labelKey: "menu.clock.worldClock",     shortcut: "⌘1",   actionType: "view-world" },
      { kind: "item", labelKey: "menu.clock.alarm",          shortcut: "⌘2",   actionType: "view-alarm" },
      { kind: "item", labelKey: "menu.clock.stopwatch",      shortcut: "⌘3",   actionType: "view-stopwatch" },
      { kind: "item", labelKey: "menu.clock.timer",          shortcut: "⌘4",   actionType: "view-timer" },
    ],
  },
  preview: {
    file: [
      { kind: "item", labelKey: "menu.file.print",           shortcut: "⌘P",   actionType: "print" },
      { kind: "item", labelKey: "menu.preview.download",     shortcut: "⌘S",   actionType: "download" },
    ],
    view: [
      { kind: "item", labelKey: "menu.preview.zoomIn",       shortcut: "⌘+",   actionType: "zoom-in" },
      { kind: "item", labelKey: "menu.preview.zoomOut",      shortcut: "⌘−",   actionType: "zoom-out" },
      { kind: "item", labelKey: "menu.preview.actualSize",   shortcut: "⌘0",   actionType: "zoom-reset" },
      { kind: "sep" },
      { kind: "item", labelKey: "menu.preview.nextPage",     shortcut: "→",    actionType: "next-page" },
      { kind: "item", labelKey: "menu.preview.previousPage", shortcut: "←",    actionType: "prev-page" },
    ],
  },
  vscode: {
    file: [
      { kind: "item", labelKey: "menu.file.save",            shortcut: "⌘S",   actionType: "save" },
    ],
    edit: [
      { kind: "item", labelKey: "menu.edit.find",            shortcut: "⌘F",   actionType: "find" },
    ],
    view: [
      { kind: "item", labelKey: "menu.vscode.commandPalette",shortcut: "⇧⌘P",  actionType: "command-palette" },
      { kind: "item", labelKey: "menu.vscode.toggleSidebar", shortcut: "⌘B",   actionType: "toggle-sidebar" },
    ],
  },
  word: {
    file: [
      { kind: "item", labelKey: "menu.file.save",            shortcut: "⌘S",   actionType: "save" },
      { kind: "item", labelKey: "menu.file.print",           shortcut: "⌘P",   actionType: "print" },
    ],
    edit: [
      { kind: "item", labelKey: "menu.edit.find",            shortcut: "⌘F",   actionType: "find" },
    ],
  },
  music: {
    view: [
      { kind: "item", labelKey: "menu.music.showLibrary",    actionType: "toggle-library" },
    ],
  },
  settings: {
    view: [
      { kind: "item", labelKey: "menu.view.showSidebar",     shortcut: "⌥⌘S",  actionType: "toggle-sidebar" },
    ],
  },
};

function frontData() {
  if (typeof document === "undefined") return;
  return document.querySelector<HTMLElement>(".window-glass-frame[data-front=true] .app-viewport > :first-child")?.dataset;
}

function unavailable(app: string, type: string) {
  const data = frontData();
  if (app === "safari") {
    if (type === "find") return data?.canFind !== "true";
    if (type === "new-tab") return data?.canTab !== "true";
    if (type === "reload" || type === "go-home") return data?.start !== "false";
  }
  if (app === "word" && type === "print") return data?.canPrint !== "true";
  if (app === "terminal" && type === "paste") return data?.busy === "true";
  if (app === "notes" && type === "delete-note") return data?.canDelete !== "true";
  if (app === "vscode" && type === "save") return data?.canSave !== "true";
  if (app === "preview") {
    if (type === "next-page") return data?.next !== "true";
    if (type === "prev-page") return data?.prev !== "true";
    return data?.canPrint !== "true";
  }
  return false;
}

/** Convert a per-app menu spec into rendered MenuItem[] for DropdownMenu. */
function specToItems(
  spec: MenuSpecItem[] | undefined,
  appId: string,
  t: (key: string) => string,
): MenuItem[] | null {
  if (!spec) return null;
  return spec.map<MenuItem>(it => {
    if (it.kind === "sep") return { label: "", separator: true };
    return {
      label: t(it.labelKey),
      shortcut: it.shortcut,
      disabled: it.disabled,
      blocked: () => unavailable(appId, it.actionType),
      action: it.disabled ? undefined : () => dispatchAppMenuAction(appId, it.actionType, it.payload),
    };
  });
}

// --- Apple Logo ---
function AppleLogo() {
  return (
    <svg
      width="13" height="16"
      viewBox="0 0 814 1000"
      fill="currentColor"
    >
      <path d="M788.1 340.9c-5.8 4.5-108.2 62.2-108.2 190.5 0 148.4 130.3 200.9 134.2 202.2-.6 3.2-20.7 71.9-68.7 141.9-42.8 61.6-87.5 123.1-155.5 123.1s-85.5-39.5-164-39.5c-76 0-103.7 40.8-165.9 40.8s-105-37.3-155.5-127.4C46.7 790.7 0 663 0 541.8c0-207.6 135.4-317.3 269-317.3 37.2 0 66.4 9.2 96.8 9.2 29.7 0 75.7-15.2 113.4-15.2 76.4 0 144.3 32.1 190.6 82.8zm-174-181.8c31.1-36.9 53.1-88.1 53.1-139.3 0-7.1-.6-14.3-1.9-20.1-50.6 1.9-110.8 33.7-147.1 75.8-28.5 32.4-55.1 83.6-55.1 135.5 0 7.8 1.3 15.6 1.9 18.1 3.2.6 8.4 1.3 13.6 1.3 45.4 0 102.5-30.4 135.5-71.3z"/>
    </svg>
  );
}

// --- Clock Widget (hydration-safe) ---
function ClockWidget() {
  const { lang, prefs } = useSystem();
  const [time, setTime] = useState("");

  useEffect(() => {
    const locale = lang === "zh" ? "zh-CN" : "en-US";
    const formatTime = () => {
      const now = new Date();
      return now.toLocaleDateString(locale, {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        second: prefs.seconds ? "2-digit" : undefined,
        hour12: !prefs.clock24,
      }).replace(/,/g, "");
    };

    setTime(formatTime());
    const timer = setInterval(() => setTime(formatTime()), prefs.seconds ? 1000 : 30000);
    return () => clearInterval(timer);
  }, [lang,prefs.seconds,prefs.clock24]);

  return <span className="text-[13px] text-white/85">{time}</span>;
}

function WifiIcon() {
  return (
    <svg width="16" height="12" viewBox="0 0 16 12" fill="none" stroke="currentColor" strokeWidth="1.5">
      <path d="M1 4c3.9-3.5 10.1-3.5 14 0" strokeLinecap="round"/>
      <path d="M3.5 7c2.5-2.2 6.5-2.2 9 0" strokeLinecap="round"/>
      <path d="M6 10c1.1-1 2.9-1 4 0" strokeLinecap="round"/>
    </svg>
  );
}

function BatteryIcon() {
  return (
    <svg width="22" height="12" viewBox="0 0 22 12" fill="none">
      <rect x="0.5" y="0.5" width="18" height="11" rx="2" stroke="currentColor" strokeWidth="1"/>
      <rect x="2" y="2" width="13" height="8" rx="1" fill="currentColor" opacity="0.3"/>
      <path d="M20 4v4a1 1 0 0 0 0-4z" fill="currentColor"/>
    </svg>
  );
}

// Status popover for the Wi-Fi / battery menu-bar icons. Real macOS opens a
// Control Center panel here; we show a compact read-only status card in the
// same glass style as the dropdown menus. Closes on outside mousedown, same
// pattern as DropdownMenu.
function usePanelPosition(align: "left" | "right") {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = ref.current!;
    const anchor = panel.parentElement!;
    const bar = anchor.parentElement!;
    function place() {
      const rect = anchor.getBoundingClientRect();
      const x = align === "left" ? rect.left : rect.right - panel.offsetWidth;
      panel.style.left = Math.max(12, Math.min(x, innerWidth - panel.offsetWidth - 12)) + "px";
    }
    place();
    bar.addEventListener("scroll", place);
    window.addEventListener("resize", place);
    return () => {
      bar.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [align]);
  return ref;
}

function StatusPopover({
  title,
  rows,
  onClose,
}: {
  title: string;
  rows: { label: string; detail?: string }[];
  onClose: () => void;
}) {
  const ref = usePanelPosition("right");

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const timer = setTimeout(() => document.addEventListener("mousedown", handler), 0);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", handler);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      className="system-popover fixed top-8 min-w-[220px] py-3 px-4 z-[10000]"
    >
      <div className="text-[13px] font-semibold text-white/90 pb-1.5">{title}</div>
      {rows.map((row) => (
        <div key={row.label} className="flex items-center justify-between py-1">
          <span className="text-[13px] text-white/85">{row.label}</span>
          {row.detail && <span className="text-[11px] text-white/50 ml-4">{row.detail}</span>}
        </div>
      ))}
    </div>
  );
}

// --- Dropdown Menu ---
interface MenuItem {
  blocked?: () => boolean;
  reason?: string;
  label: string;
  shortcut?: string;
  separator?: boolean;
  disabled?: boolean;
  action?: () => void;
}

function DropdownMenu({
  items,
  onClose,
}: {
  items: MenuItem[];
  onClose: () => void;
}) {
  const ref = usePanelPosition("left");
  const editor = useRef<HTMLElement | null>(currentEditor());
  const selection = useRef<Range | undefined>(undefined);
  useLayoutEffect(() => {
    const range = window.getSelection();
    if (editor.current?.isContentEditable && range?.rangeCount && editor.current.contains(range.anchorNode)) {
      selection.current = range.getRangeAt(0).cloneRange();
    }
  }, []);
  function restoreEditor() {
    const el = editor.current;
    if (!el?.isConnected || !el.closest(".window-glass-frame[data-front=true]")) return;
    el.focus({ preventScroll: true });
    if (selection.current) {
      const current = window.getSelection();
      current?.removeAllRanges();
      current?.addRange(selection.current);
    }
  }
  const t = useT();

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const timer = setTimeout(() => document.addEventListener("mousedown", handler), 0);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("mousedown", handler);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="menu"
      onKeyDown={moveMenuFocus}
      className="system-popover menu-list fixed top-8 min-w-[252px] z-[10000]"
    >
      {items.map((item, i) =>
        item.separator ? (
          <div
            key={`sep-${i}`}
            className="my-1 mx-3 h-px"
            style={{ backgroundColor: "rgba(255,255,255,0.12)" }}
          />
        ) : (
          <button
            key={item.label + i}
            role="menuitem"
            title={item.disabled || !item.action ? t("menu.unsupported") : item.blocked?.() ? item.reason || t("menu.notAvailable") : undefined}
            disabled={!!item.disabled || !item.action || item.blocked?.()}
            onClick={() => { if (item.reason) restoreEditor(); if (!item.blocked?.()) item.action?.(); onClose(); }}
          >
            <span>{item.label}</span>
            {item.shortcut && (
              <span className="text-[12px] opacity-50 ml-6">{item.shortcut}</span>
            )}
          </button>
        )
      )}
    </div>
  );
}

// Stable menu key type (used for openMenu state — language-independent)
type MenuKey = "apple" | "app" | "File" | "Edit" | "View" | "Go" | "Window" | "Help";

// --- Menu Bar Component ---
export function MenuBar({
  activeAppName = "Finder",
  activeAppId = null,
  onRecentApp,
  inputMethod = "en",
  onToggleInputMethod,
  onSpotlight,
  onNewFinderWindow,
  onCloseWindow,
  onMinimizeWindow,
  onZoomWindow,
  onSnap,
  onCalendar,
  onAboutThisMac,
  onSystemSettings,
  onQuitApp,
  onHideApp,
  onHideOthers,
  onShowAll,
  onShowLaunchpad,
  onShowMissionControl,
  onLockScreen,
  onLogOut,
  onSleep,
  onRestart,
  onShutDown,
}: {
  activeAppName?: string;
  activeAppId?: string | null;
  onRecentApp: (id:string)=>void;
  inputMethod?: "en" | "zh";
  onToggleInputMethod?: () => void;
  onSpotlight?: () => void;
  onNewFinderWindow?: () => void;
  onCloseWindow?: () => void;
  onMinimizeWindow?: () => void;
  onZoomWindow?: () => void;
  onSnap?: (right: boolean) => void;
  onCalendar?: () => void;
  onAboutThisMac?: () => void;
  onSystemSettings?: () => void;
  onQuitApp?: () => void;
  onHideApp?: () => void;
  onHideOthers?: () => void;
  onShowAll?: () => void;
  /** Open the system Launchpad overlay (matches the Dock icon + F4 trigger). */
  onShowLaunchpad?: () => void;
  /** Open the system Mission Control overlay (matches the Dock icon + F3). */
  onShowMissionControl?: () => void;
  onLockScreen?: () => void;
  onLogOut?: () => void;
  onSleep?: () => void;
  onRestart?: () => void;
  onShutDown?: () => void;
}) {
  const t = useT();
  const {processes, kill} = useProcesses();
  const { state: windows,focusWindow } = useWindowManager();
  const running = [...processes.values()].filter(p => windows.windows.has(p.windowId));
  const [recentApps,setRecentApps] = useState<string[]>([]);
  const [picker,setPicker] = useState<"recent"|"quit">("recent");
  const choices = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (activeAppId) setRecentApps(old => [activeAppId,...old.filter(id=>id!==activeAppId)].slice(0,10));
  },[activeAppId]);
  const help = useRef<HTMLDialogElement>(null);
  const [context, setContext] = useState<{x:number; y:number; id:string; title:boolean} | null>(null);
  const [openMenu, setOpenMenu] = useState<MenuKey | null>(null);
  // Which status popover (Wi-Fi / battery) is showing, if any.
  const [statusPanel, setStatusPanel] = useState<null | "wifi" | "battery">(null);
  useEffect(() => {
    if (!openMenu && !statusPanel) return;
    function dismiss(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpenMenu(null);
        setStatusPanel(null);
      }
    }
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [openMenu, statusPanel]);

  // Resolve localized app name from appId, fall back to prop
  const localizedAppName = activeAppId && APP_NAME_KEYS[activeAppId]
    ? t(APP_NAME_KEYS[activeAppId])
    : activeAppName;

  // Build menus using translations
  const appleMenuItems: MenuItem[] = [
    { label: t("menu.apple.about"), action: onAboutThisMac },
    { label: "", separator: true },
    { label: t("menu.apple.systemSettings"), shortcut: "⌘,", action: onSystemSettings },
    { label: t("menu.apple.appStore"), action: () => window.open("https://apps.apple.com/","_blank","noopener,noreferrer") },
    { label: "", separator: true },
    { label: t("menu.apple.recentItems"), disabled: !recentApps.length, action:()=>{setPicker("recent");choices.current?.showModal();} },
    { label: "", separator: true },
    { label: t("menu.apple.forceQuit"), shortcut: "⌥⌘⎋", disabled: !running.length, action:()=>{setPicker("quit");choices.current?.showModal();} },
    { label: "", separator: true },
    { label: t("menu.apple.sleep"), action: onSleep },
    { label: t("menu.apple.restart"), action: onRestart },
    { label: t("menu.apple.shutdown"), action: onShutDown },
    { label: "", separator: true },
    { label: t("menu.apple.lockScreen"), action: onLockScreen },
    { label: t("menu.apple.logOut"), action: onLogOut },
  ];

  const isFinder = activeAppId === "finder";
  const finder = isFinder ? frontData() : undefined;
  const zh = useSystem().lang === "zh";
  const appSpec: AppMenuSpec | undefined = activeAppId ? APP_MENU_SPECS[activeAppId] : undefined;

  // ── File menu ──────────────────────────────────────────────────────────
  const finderFileMenu: MenuItem[] = [
    { label: t("menu.file.newFinderWindow"), shortcut: "⌘N", action: onNewFinderWindow },
    { label: t("menu.file.newFolder"), shortcut: "⇧⌘N", blocked: () => frontData()?.create !== "true", action: () => dispatchFinderAction("newFolder") },
    { label: t("menu.file.newTab"), shortcut: "⌘T", action:()=>dispatchFinderAction("newTab") },
    { label: "", separator: true },
    { label: t("menu.file.open"), shortcut: "⌘O", blocked: () => frontData()?.selectedFile !== "true", action: () => dispatchFinderAction("open") },
    { label: t("menu.file.closeWindow"), shortcut: "⌘W", action: onCloseWindow },
    { label: "", separator: true },
    { label: t("menu.file.getInfo"), shortcut: "⌘I", blocked: () => frontData()?.selectedFile !== "true", action: () => dispatchFinderAction("getInfo") },
    { label: "", separator: true },
    { label: t("menu.file.moveToTrash"), shortcut: "⌘⌫", blocked: () => frontData()?.canTrash !== "true", action: () => dispatchFinderAction("trash") },
  ];
  const fallbackFileMenu: MenuItem[] = [
    { label: t("menu.file.closeWindow"), shortcut: "⌘W", action: onCloseWindow },
  ];
  const fileMenuItems: MenuItem[] = isFinder
    ? finderFileMenu
    : ((activeAppId ? specToItems(appSpec?.file, activeAppId, t) : null)) ?? fallbackFileMenu;

  // ── Edit menu ──────────────────────────────────────────────────────────
  const editMenuItems: MenuItem[] = isFinder
    ? [{label:t("menu.edit.find"), shortcut:"⌘F", action:() => dispatchFinderAction("find")}]
    : (activeAppId ? specToItems(appSpec?.edit, activeAppId, t) : null) ?? [];

  // ── View menu ──────────────────────────────────────────────────────────
  const finderViewMenu: MenuItem[] = [
    { label: t("menu.view.asIcons"), shortcut: "⌘1", action: () => dispatchFinderAction("setView", { view: "icons" }) },
    { label: t("menu.view.asList"), shortcut: "⌘2", action: () => dispatchFinderAction("setView", { view: "list" }) },
    { label: t("menu.view.asColumns"), shortcut: "⌘3", action:()=>dispatchFinderAction("setView",{view:"columns"}) },
    { label: t("menu.view.asGallery"), shortcut: "⌘4", action:()=>dispatchFinderAction("setView",{view:"gallery"}) },
    { label: "", separator: true },
    { label: finder?.sidebar === "true" ? (zh ? "隐藏边栏" : "Hide Sidebar") : t("menu.view.showSidebar"), shortcut: "⌥⌘S", action: () => dispatchFinderAction("sidebar") },
    { label: finder?.preview === "true" ? (zh ? "隐藏预览" : "Hide Preview") : t("menu.view.showPreview"), shortcut: "⇧⌘P", blocked: () => frontData()?.canPreview !== "true", action: () => dispatchFinderAction("togglePreview") },
    { label: "", separator: true },
    { label: finder?.pathBar === "true" ? (zh ? "隐藏路径栏" : "Hide Path Bar") : t("menu.view.showPathBar"), shortcut: "⌥⌘P", action: () => dispatchFinderAction("togglePathBar") },
    { label: finder?.status === "true" ? (zh ? "隐藏状态栏" : "Hide Status Bar") : t("menu.view.showStatusBar"), action: () => dispatchFinderAction("status") },
  ];
  const fallbackViewMenu: MenuItem[] = [];
  const viewMenuItems: MenuItem[] = isFinder
    ? finderViewMenu
    : ((activeAppId ? specToItems(appSpec?.view, activeAppId, t) : null)) ?? fallbackViewMenu;

  // Trailing block shared by both Finder and non-Finder Go menus: a separator
  // plus the Launchpad entry. Mirrors macOS placing Launchpad under Go in
  // older releases (its true home was the dock + F4, but the menu entry is
  // useful when keyboard discovery is the only path).
  const launchpadGoEntry: MenuItem[] = onShowLaunchpad
    ? [
        { label: "", separator: true },
        { label: t("dock.launchpad"), shortcut: "F4", action: onShowLaunchpad },
      ]
    : [];

  const goMenuItems: MenuItem[] = isFinder ? [
    { label: t("menu.go.back"), shortcut: "⌘[", blocked: () => frontData()?.back !== "true", action: () => dispatchFinderAction("goBack") },
    { label: t("menu.go.forward"), shortcut: "⌘]", blocked: () => frontData()?.forward !== "true", action: () => dispatchFinderAction("goForward") },
    { label: t("menu.go.enclosingFolder"), shortcut: "⌘↑", blocked: () => !frontData()?.path || frontData()?.path === "/", action: () => dispatchFinderAction("up") },
    { label: "", separator: true },
    { label: t("menu.go.recents"), shortcut: "⇧⌘F", action:()=>dispatchFinderAction("recents") },
    { label: t("menu.go.documents"), shortcut: "⇧⌘O", action: () => dispatchFinderAction("navigate", { path: "/Users/guest/Documents" }) },
    { label: t("menu.go.desktop"), shortcut: "⇧⌘D", action: () => dispatchFinderAction("navigate", { path: "/Users/guest/Desktop" }) },
    { label: t("menu.go.downloads"), shortcut: "⌥⌘L", action: () => dispatchFinderAction("navigate", { path: "/Users/guest/Downloads" }) },
    { label: t("menu.go.home"), shortcut: "⇧⌘H", action: () => dispatchFinderAction("navigate", {path: "/Users/guest"}) },
    { label: "", separator: true },
    { label: t("menu.go.goToFolder"), shortcut: "⇧⌘G", action: () => dispatchFinderAction("goToFolder") },
    ...launchpadGoEntry,
  ] : launchpadGoEntry.slice(1);

  // Mission Control is shared by all apps' Window menu — same as macOS where
  // it lives under the universal Window menu regardless of focused app.
  const missionControlEntry: MenuItem[] = onShowMissionControl
    ? [
        { label: "", separator: true },
        { label: t("dock.missionControl"), shortcut: "F3", action: onShowMissionControl },
      ]
    : [];

  const windowMenuItems: MenuItem[] = [
    {label:zh?"切换窗口":"Cycle Windows",shortcut:"⌃`",disabled:running.filter(p=>windows.windows.get(p.windowId)?.status!=="minimized").length<2,action:()=>{const id=windows.windowOrder.find(i=>windows.windows.get(i)?.status!=="minimized");if(id)focusWindow(id);}},
    { label: t("menu.window.minimize"), shortcut: "⌘M", action: onMinimizeWindow },
    { label: t("menu.window.zoom"), action: onZoomWindow },
    { label: "", separator: true },
    { label: t("menu.window.moveLeft"), disabled: !onSnap, action: () => onSnap?.(false) },
    { label: t("menu.window.moveRight"), disabled: !onSnap, action: () => onSnap?.(true) },
    { label: "", separator: true },
    { label: t("menu.window.bringAllToFront"), action: onShowAll },
    ...missionControlEntry,
  ];

  const helpMenuItems: MenuItem[] = [
    { label: t("menu.shortcuts"), shortcut:"⌘/", action: () => help.current?.showModal() },
    { label: "Spotlight", shortcut:"⌘Space", action: onSpotlight },
  ];

  const menuMap: Partial<Record<MenuKey, MenuItem[]>> = {
    File: fileMenuItems,
    Edit: editMenuItems,
    View: viewMenuItems,
    Go: goMenuItems,
    Window: windowMenuItems,
    Help: helpMenuItems,
  };

  if (activeAppId === "safari") {
    menuMap.Go = [
      {label: t("menu.go.back"), shortcut: "⌘[", blocked: () => frontData()?.back !== "true", action: () => dispatchAppMenuAction("safari","go-back")},
      {label: t("menu.go.forward"), shortcut: "⌘]", blocked: () => frontData()?.forward !== "true", action: () => dispatchAppMenuAction("safari","go-forward")},
      ...launchpadGoEntry,
    ];
  }
  if (activeAppId && ["snake","minesweeper","game2048","tetris"].includes(activeAppId)) {
    menuMap.File = [
      { label: zh ? "重新开始" : "Restart", action: () => dispatchAppMenuAction(activeAppId, "restart") },
      { label: t("menu.file.closeWindow"), shortcut: "⌘W", action: onCloseWindow },
    ];
    menuMap.View = Array.from({length:11},(_,i)=>i).map(level => ({
      label: level ? (zh ? "第 " + level + " 关" : "Stage " + level) : (zh ? "经典" : "Classic"),
      action: () => dispatchAppMenuAction(activeAppId, "stage", { level }),
    }));
  }

  function command(label: string, type: string, shortcut?: string, flag?: string): MenuItem {
    return {
      label, shortcut,
      blocked: flag ? () => frontData()?.[flag] !== "true" : undefined,
      action: () => {
        if (isFinder) dispatchFinderAction(type);
        else if (activeAppId) dispatchAppMenuAction(activeAppId, type);
      },
    };
  }
  const file = menuMap.File!;
  const edit = menuMap.Edit!;
  const view = menuMap.View!;
  const go = menuMap.Go!;
  const game = !!activeAppId && ["snake","game2048","tetris","minesweeper"].includes(activeAppId);
  const gameAction = (type: string, label: string, shortcut?: string) => ({
    ...command(label, type, shortcut),
    blocked: () => !document.querySelector(`.window-glass-frame[data-front=true] [data-game-control="${type}"]:enabled:not([inert] *)`),
  });

  if (activeAppId && !file.some(i => i.shortcut === "⌘W")) file.push({label:t("menu.file.closeWindow"), shortcut:"⌘W", action:onCloseWindow});
  if (!activeAppId) menuMap.File = [{label:t("menu.file.newFinderWindow"), shortcut:"⌘N", action:onNewFinderWindow}];
  if (game) {
    file[0].shortcut = "⇧⌘R";
    view.forEach((item,index) => { if (index<10) item.shortcut = "⌘" + index; });
  }
  function control(key:string,label:string,shortcut?:string) {
    const button=()=>document.querySelector<HTMLElement>('.window-glass-frame[data-front=true] [data-command="'+key+'"]:enabled');
    return {label,shortcut,blocked:()=>!button(),action:()=>button()?.click()};
  }
  if(activeAppId==="freeform"){
    file.unshift(control("note",zh?"新建便签":"New note","⌘N"),control("export",zh?"导出 PNG":"Export PNG","⇧⌘E"));
    view.unshift(control("home",zh?"回到原点":"Return to origin","⌘0"));
  }
  if(activeAppId==="photos") file.unshift(control("import",zh?"导入照片":"Import photos","⌘O"));
  if(activeAppId==="projects") file.unshift(control("demo",zh?"运行演示":"Launch demo"));
  if(activeAppId==="weather") view.unshift(control("apply",zh?"应用到桌面":"Apply to desktop"));
  if(activeAppId==="maps") view.unshift(control("rotate",zh?"切换旋转":"Toggle rotation"),control("visit",zh?"切换到访标记":"Toggle visited"));
  if(activeAppId==="arcade") file.unshift(control("daily",zh?"每日挑战":"Daily challenge"));
  if(activeAppId==="music") view.unshift(control("mini",zh?"切换迷你播放器":"Toggle mini player"));
  switch (activeAppId) {
    case "finder":
      file.push(command(t("menu.rename"),"rename","⌘E","rename"),command(t("menu.duplicate"),"duplicate","⌘D","duplicate"));
      edit.unshift(command(t("menu.edit.copy"),"copy","⌘C","copy"),command(t("menu.edit.paste"),"paste","⌘V","paste"));
      break;
    case "textedit":
      file.unshift(command(t("menu.file.open"),"open","⌘O"));
      view.push(command(t("menu.wordWrap"),"toggle-wrap","⌥⌘W"));
      break;
    case "notes": file.unshift(command(t("menu.duplicate"),"duplicate-note","⌘D","canDuplicate")); break;
    case "preview": file.unshift(command(t("preview.openResume"),"open-resume","⌘O","canResume")); break;
    case "calendar":
      go.unshift(command(t("menu.go.back"),"previous","⌘["),command(t("menu.go.forward"),"next","⌘]"));
      break;
    case "settings":
      edit.push(command(t("menu.edit.find"),"find","⌘F"));
      go.unshift(command(t("menu.go.back"),"back","⌘[","canBack"),command(t("menu.go.forward"),"forward","⌘]","canForward"));
      for (const [i,id] of ["general","appearance","wallpaper"].entries()) {
        view.push(command(t("settings."+id),"show-"+id,"⌘"+(i+1)));
      }
      break;
    case "terminal":
      file.unshift(command(zh ? "列出文件" : "List Files","ls",undefined,"canRun"),
        command(zh ? "命令历史" : "Command History","history",undefined,"canRun"));
      edit.push(command(t("menu.edit.selectAll"),"select-all","⌘A"));
      helpMenuItems.unshift(command(zh ? "可用命令" : "Available Commands","help",undefined,"canRun"));
      break;
    case "music":
      file.unshift(command(zh ? "在 Spotify 中打开" : "Open in Spotify","open-playlist","⌘O"),
        command(t("menu.view.reload"),"reload","⌘R"));
      view.push(...["bars","wave","off"].map((mode,i)=> command(t("music.viz."+mode),mode,"⌘"+(i+1))));
      break;
    case "minesweeper": edit.push(gameAction("flag",t("game.flag"),"⌘F")); break;
    case "game2048": edit.push(gameAction("undo",t("menu.edit.undo"),"⌘Z")); break;
    case "snake":
      edit.push(gameAction("start",t("game.start"),"Space"));
      break;
    case "tetris": edit.push(gameAction("drop",t("game.drop"),"Shift"),gameAction("hold",zh?"暂存":"Hold","C")); break;
  }
  if (activeAppId === "snake" || activeAppId === "tetris") {
    edit.push(gameAction("pause",t("game.pause"),"Space"),gameAction("resume",t("game.resume"),"Space"));
  }

  if (!game && !isFinder && activeAppId !== "terminal" && activeAppId) {
    const operations = ["undo","redo","cut","copy","paste","selectAll"];
    edit.unshift(...operations.map((op,i) => ({
      label: t("menu.edit."+op), shortcut:["⌘Z","⇧⌘Z","⌘X","⌘C","⌘V","⌘A"][i],
      blocked: () => !editingAvailable(op),
      reason: zh ? "请先聚焦文本或选择内容" : "Focus a text field or select text first",
      action: () => void editSelection(op,t("menu.clipboardHint")),
    })));
  }
  if (!activeAppId) menuMap.Edit = [{label:t("menu.edit.find"),action:onSpotlight}];
  if (!view.length) view.push({label:t("menu.window.zoom"),action:onZoomWindow});
  if (activeAppId) menuMap.Edit = edit;

  useEffect(() => {
    function rightClick(e: MouseEvent) {
      if (e.defaultPrevented || !(e.target instanceof Element) ||
          e.target.closest("input,textarea,[contenteditable=true],a,.menu-list,.traffic-lights,video,audio,[role=dialog]")) return;
      const frame = e.target.closest<HTMLElement>(".window-glass-frame[data-front=true]");
      if (!frame || !frame.dataset.windowId || document.querySelector("[data-overlay],dialog[open]")) return;
      e.preventDefault();
      setOpenMenu(null);
      setStatusPanel(null);
      setContext({x:e.clientX, y:e.clientY, id:frame.dataset.windowId, title:!!e.target.closest(".window-cap")});
    }
    document.addEventListener("contextmenu", rightClick);
    return () => document.removeEventListener("contextmenu", rightClick);
  }, []);

  const keys = [...file,...edit,...view,...go,...windowMenuItems].filter(i=>i.shortcut && !i.disabled && i.action);
  const contextItems = !context ? [] : (context.title ? [...windowMenuItems, ...file.filter(i=>i.shortcut==="⌘W")] :
    [...file.filter(i=>i.shortcut!=="⌘W"),...edit.filter(i=>!i.reason),...view,...go.filter(i=>i.shortcut!=="F4"),helpMenuItems[0]])
    .filter(i=>!i.separator && i.action)
    .map(i=>({...i,disabled:!!i.disabled || !!i.blocked?.()}));

  useEffect(() => {
    function activate(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || !e.metaKey || e.ctrlKey || e.repeat ||
          document.querySelector("[data-overlay],dialog[open],.window-glass-frame[data-front=true] [role=dialog]")) return;
      // On macOS Option can produce ß, π, dead keys, etc. Match the letter
      // printed on the key for Option commands, keeping other layouts intact.
      const letter = e.altKey && /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : e.key;
      const keyName = letter.toLowerCase();
      if (keyName === "backspace" && activeAppId === "notes" && !e.shiftKey && !e.altKey && !currentEditor() &&
          frontData()?.canDelete === "true") {
        e.preventDefault();
        dispatchAppMenuAction("notes","delete-note");
        return;
      }
      if (keyName === "h" && !e.shiftKey) {
        e.preventDefault();
        if (e.altKey) onHideOthers?.(); else onHideApp?.();
        return;
      }
      if (["q","backspace","delete"].includes(keyName) || (keyName === "w" && !e.altKey)) return;
      if (currentEditor() && ["a","z","x","c","v"].includes(keyName)) return;
      const key = ({ Escape: "⎋", ArrowUp: "↑", "-": "−", "=": "+" } as Record<string,string>)[e.key] || letter.toUpperCase();
      const shortcut = (e.altKey ? "⌥" : "") + (e.shiftKey && key !== "+" ? "⇧" : "") + "⌘" + key;
      const item = [...Object.values(menuMap).flat(),...appleMenuItems].find(i => i.shortcut === shortcut && i.action && !i.disabled && !i.blocked?.());
      if (!item) return;
      e.preventDefault();
      item.action?.();
      setOpenMenu(null);
    }
    window.addEventListener("keydown", activate);
    return () => window.removeEventListener("keydown", activate);
  });

  const standardMenus: Array<{ key: MenuKey; label: string }> = [
    { key: "File",   label: t("menubar.file") },
    { key: "Edit",   label: t("menubar.edit") },
    { key: "View",   label: t("menubar.view") },
    { key: "Go",     label: t("menubar.go") },
    { key: "Window", label: t("menubar.window") },
    { key: "Help",   label: t("menubar.help") },
  ];

  const handleMenuClick = useCallback((menuKey: MenuKey) => {
    // Explicitly close any status popover — menus and popovers are mutually
    // exclusive. Relying on the popover's outside-mousedown handler alone is
    // an implicit contract that breaks if trigger events ever change.
    setStatusPanel(null);
    setOpenMenu((prev) => (prev === menuKey ? null : menuKey));
  }, []);

  const closeMenu = useCallback(() => setOpenMenu(null), []);

  const handleMenuHover = useCallback((menuKey: MenuKey) => {
    if (openMenu !== null) setOpenMenu(menuKey);
  }, [openMenu]);

  return (
    <header
      onMouseDown={e => { if (e.target instanceof Element && e.target.closest("button")) e.preventDefault(); }}
      onKeyDown={e => {
        if ((e.key === "ArrowDown" || e.key === "ArrowUp") && (e.target as Element).matches("button[aria-expanded]")) {
          e.preventDefault();
          const trigger = e.target as HTMLButtonElement;
          if (trigger.getAttribute("aria-expanded") === "false") trigger.click();
          const last = e.key === "ArrowUp";
          requestAnimationFrame(() => {
            const items = trigger.parentElement?.querySelectorAll<HTMLButtonElement>(".menu-list button:enabled");
            if (items?.length) items[last ? items.length - 1 : 0].focus();
          });
        }
      }}
      className="system-bar fixed top-0 left-0 right-0 h-7 z-[9999] flex items-center justify-between"
    >
      {context && context.id === document.querySelector<HTMLElement>(".window-glass-frame[data-front=true]")?.dataset.windowId &&
        <ContextMenu x={context.x} y={context.y} items={contextItems} onClose={() => setContext(null)} />}
      <dialog ref={choices} className="app-reference app-picker">
        <form method="dialog"><button className="float-right" aria-label={t("menu.file.closeWindow")}>×</button></form>
        <strong>{t(picker === "quit" ? "menu.apple.forceQuit" : "menu.apple.recentItems")}</strong>
        {picker === "recent" ? recentApps.map(id=><button key={id} onClick={()=>{choices.current?.close(); onRecentApp(id);}}>{t(APP_NAME_KEYS[id] ?? id)}</button>)
          : running.map(p=><button key={p.id} onClick={()=>{
            if (window.confirm(zh ? "强制退出此窗口？未保存的更改会丢失。" : "Force quit this window? Unsaved changes will be lost.")) {
              choices.current?.close(); kill(p.id);
            }
          }}>{t(APP_NAME_KEYS[p.appId] ?? p.appId)} · {windows.windows.get(p.windowId)?.title}</button>)}
      </dialog>
      <dialog ref={help} className="app-reference" aria-label={t("menu.shortcuts")}
        onClick={e => { if (e.target === e.currentTarget) help.current?.close(); }}>
        <div>
          <button className="float-right" aria-label={t("menu.file.closeWindow")} onClick={()=>help.current?.close()}>×</button>
          <strong>{localizedAppName}</strong> · {getApp(activeAppId || "finder")?.version}
          <h2>{t("menu.shortcuts")}</h2>
          {keys.map((item,i) => <div key={i}><span>{item.label}</span><kbd>{item.shortcut}</kbd></div>)}
          <p>{zh ? "系统或浏览器可能优先处理部分组合键，可从菜单执行相同操作。" : "If your browser reserves a shortcut, use the corresponding menu item."}</p>
        </div>
      </dialog>
      <div className="flex items-center">
        {/* Apple menu */}
        <div className="relative">
          <button
            className="flex items-center justify-center h-7 rounded hover:bg-white/10 text-white"
            style={{ width: 36, minWidth: 36 }}
            onClick={() => handleMenuClick("apple")}
            aria-label="Apple"
            aria-expanded={openMenu === "apple"}
            onMouseEnter={() => handleMenuHover("apple")}
          >
            <AppleLogo />
          </button>
          {openMenu === "apple" && (
            <DropdownMenu items={appleMenuItems} onClose={closeMenu} />
          )}
        </div>

        {/* Active app name */}
        <div className="relative" style={{ marginLeft: 4, marginRight: 8 }}>
          <button
            className="text-[13px] font-semibold text-white/85 rounded hover:bg-white/10 h-7 flex items-center"
            style={{ paddingLeft: 8, paddingRight: 8 }}
            onClick={() => handleMenuClick("app")}
            aria-expanded={openMenu === "app"}
            onMouseEnter={() => handleMenuHover("app")}
          >
            {localizedAppName}
          </button>
          {openMenu === "app" && (
            <DropdownMenu
              items={[
                { label: t("menu.app.about", { name: localizedAppName }), action: () => help.current?.showModal() },
                { label: "", separator: true },
                { label: t("menu.app.hide", { name: localizedAppName }), shortcut: "⌘H", action: onHideApp },
                { label: t("menu.app.hideOthers"), shortcut: "⌥⌘H", action: onHideOthers },
                { label: t("menu.app.showAll"), action: onShowAll },
                { label: "", separator: true },
                { label: t("menu.app.quit", { name: localizedAppName }), shortcut: "⌘Q", action: onQuitApp },
              ]}
              onClose={closeMenu}
            />
          )}
        </div>

        {/* Standard menus */}
        {standardMenus.map(({ key, label }) => (
          <div key={key} className="relative">
            <button
              className="text-[13px] text-white/85 rounded hover:bg-white/10 h-7 flex items-center"
              style={{ paddingLeft: 8, paddingRight: 8 }}
              onClick={() => handleMenuClick(key)}
              aria-expanded={openMenu === key}
              onMouseEnter={() => handleMenuHover(key)}
            >
              {label}
            </button>
            {openMenu === key && menuMap[key] && (
              <DropdownMenu items={menuMap[key]!} onClose={closeMenu} />
            )}
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2 text-white">
        <ControlCenter open={onRecentApp} />
        {/* Mission Control — three-rectangle stack glyph echoing the dock icon */}
        {onShowMissionControl && (
          <button
            onClick={onShowMissionControl}
            className="flex items-center justify-center w-6 h-7 rounded hover:bg-white/10 opacity-70 hover:opacity-100"
            title={t("dock.missionControl")}
          >
            <svg width="14" height="11" viewBox="0 0 14 11" fill="none">
              <rect x="0.5"  y="0.5" width="9"  height="6.2" rx="1" stroke="currentColor" strokeWidth="1" />
              <rect x="2.5"  y="2.5" width="9"  height="6.2" rx="1" stroke="currentColor" strokeWidth="1" fill="currentColor" fillOpacity="0.15"/>
              <rect x="0.5"  y="4.5" width="9"  height="6"   rx="1" stroke="currentColor" strokeWidth="1" fill="currentColor" fillOpacity="0.3"/>
            </svg>
          </button>
        )}
        {/* Launchpad — 3×3 grid glyph */}
        {onShowLaunchpad && (
          <button
            onClick={onShowLaunchpad}
            className="flex items-center justify-center w-6 h-7 rounded hover:bg-white/10 opacity-70 hover:opacity-100"
            title={t("dock.launchpad")}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">
              {[0, 1, 2].flatMap((row) =>
                [0, 1, 2].map((col) => (
                  <rect key={`${row}-${col}`} x={1 + col * 4.5} y={1 + row * 4.5} width="3" height="3" rx="0.7" />
                )),
              )}
            </svg>
          </button>
        )}
        {/* Spotlight */}
        <button
          onClick={onSpotlight}
          className="flex items-center justify-center w-6 h-7 rounded hover:bg-white/10 opacity-70 hover:opacity-100"
          title={t("menubar.spotlight")}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>
          </svg>
        </button>
        {/* Input method toggle */}
        <button
          onClick={onToggleInputMethod}
          className="text-[13px] text-white/85 px-2 py-0.5 rounded hover:bg-white/10 font-medium"
          style={{ minWidth: 28 }}
        >
          {inputMethod === "en" ? "En" : "中"}
        </button>
        {/* Wi-Fi / battery — clicking opens a compact status card, echoing the
            Control Center panels real macOS shows from these icons. */}
        <div className="relative">
          <button
            onClick={() => { setOpenMenu(null); setStatusPanel(statusPanel === "wifi" ? null : "wifi"); }}
            className="flex items-center justify-center w-6 h-7 rounded hover:bg-white/10 opacity-70 hover:opacity-100"
            title={t("menubar.wifi.title")}
            aria-expanded={statusPanel === "wifi"}
          >
            <WifiIcon />
          </button>
          {statusPanel === "wifi" && (
            <StatusPopover
              title={t("menubar.wifi.title")}
              rows={[{ label: "K4RTO-Net", detail: t("menubar.wifi.connected") }]}
              onClose={() => setStatusPanel(null)}
            />
          )}
        </div>
        <div className="relative">
          <button
            onClick={() => { setOpenMenu(null); setStatusPanel(statusPanel === "battery" ? null : "battery"); }}
            className="flex items-center justify-center w-7 h-7 rounded hover:bg-white/10 opacity-70 hover:opacity-100"
            title={t("menubar.battery.title")}
            aria-expanded={statusPanel === "battery"}
          >
            <BatteryIcon />
          </button>
          {statusPanel === "battery" && (
            <StatusPopover
              title={t("menubar.battery.title")}
              rows={[
                { label: "100%", detail: t("menubar.battery.charged") },
                { label: t("menubar.battery.source"), detail: t("menubar.battery.adapter") },
              ]}
              onClose={() => setStatusPanel(null)}
            />
          )}
        </div>
        <button onClick={onCalendar} title={t("dock.calendar")}><ClockWidget /></button>
      </div>
    </header>
  );
}
