"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useT, useSystem } from "@/contexts/SystemContext";
import { moveMenuFocus } from "@/components/shared/ContextMenu";
import { dispatchAppMenuAction } from "@/lib/menubar/appMenu";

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
      { kind: "item", labelKey: "menu.file.newWindow",       shortcut: "⌘N",   actionType: "new-window", disabled: true },
      { kind: "item", labelKey: "menu.file.newTab",          shortcut: "⌘T",   actionType: "new-tab" },
      { kind: "item", labelKey: "menu.file.openLocation",    shortcut: "⌘L",   actionType: "focus-address" },
      { kind: "sep" },
      { kind: "item", labelKey: "menu.file.closeTab",        shortcut: "⌘W",   actionType: "close-tab" },
    ],
    edit: [
      { kind: "item", labelKey: "menu.edit.find",            shortcut: "⌘F",   actionType: "find", disabled: true },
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
      { kind: "item", labelKey: "menu.calendar.week",        shortcut: "⌘2",   actionType: "view-week", disabled: true },
      { kind: "item", labelKey: "menu.calendar.month",       shortcut: "⌘3",   actionType: "view-month" },
      { kind: "item", labelKey: "menu.calendar.year",        shortcut: "⌘4",   actionType: "view-year", disabled: true },
      { kind: "sep" },
      { kind: "item", labelKey: "menu.calendar.goToToday",   shortcut: "⌘T",   actionType: "go-today" },
    ],
  },
  clock: {
    view: [
      { kind: "item", labelKey: "menu.clock.worldClock",     shortcut: "⌘1",   actionType: "view-world" },
      { kind: "item", labelKey: "menu.clock.alarm",          shortcut: "⌘2",   actionType: "view-alarm", disabled: true },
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
      { kind: "item", labelKey: "menu.vscode.commandPalette",shortcut: "⌘⇧P",  actionType: "command-palette", disabled: true },
      { kind: "item", labelKey: "menu.vscode.toggleSidebar", shortcut: "⌘B",   actionType: "toggle-sidebar" },
    ],
  },
  word: {
    file: [
      { kind: "item", labelKey: "menu.file.save",            shortcut: "⌘S",   actionType: "save" },
      { kind: "item", labelKey: "menu.file.print",           shortcut: "⌘P",   actionType: "print", disabled: true },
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
    if (type === "new-tab") return data?.canTab !== "true";
    if (type === "reload" || type === "go-home") return data?.start !== "false";
  }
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
  const { lang } = useSystem();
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
        hour12: lang !== "zh",
      }).replace(/,/g, "");
    };

    setTime(formatTime());
    const timer = setInterval(() => setTime(formatTime()), 30000);
    return () => clearInterval(timer);
  }, [lang]);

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
            disabled={!!item.disabled || !item.action || item.blocked?.()}
            onClick={() => { item.action?.(); onClose(); }}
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
    { label: t("menu.apple.appStore"), disabled: true },
    { label: "", separator: true },
    { label: t("menu.apple.recentItems"), disabled: true },
    { label: "", separator: true },
    { label: t("menu.apple.forceQuit"), shortcut: "⌥⌘⎋", disabled: true },
    { label: "", separator: true },
    { label: t("menu.apple.sleep"), action: onSleep },
    { label: t("menu.apple.restart"), action: onRestart },
    { label: t("menu.apple.shutdown"), action: onShutDown },
    { label: "", separator: true },
    { label: t("menu.apple.lockScreen"), shortcut: "⌃⌘Q", action: onLockScreen },
    { label: t("menu.apple.logOut"), shortcut: "⇧⌘Q", action: onLogOut },
  ];

  const isFinder = activeAppId === "finder";
  const finder = isFinder ? frontData() : undefined;
  const zh = useSystem().lang === "zh";
  const appSpec: AppMenuSpec | undefined = activeAppId ? APP_MENU_SPECS[activeAppId] : undefined;

  // ── File menu ──────────────────────────────────────────────────────────
  const finderFileMenu: MenuItem[] = [
    { label: t("menu.file.newFinderWindow"), shortcut: "⌘N", action: onNewFinderWindow },
    { label: t("menu.file.newFolder"), shortcut: "⇧⌘N", blocked: () => frontData()?.create !== "true", action: () => dispatchFinderAction("newFolder") },
    { label: t("menu.file.newTab"), shortcut: "⌘T", disabled: true },
    { label: "", separator: true },
    { label: t("menu.file.open"), shortcut: "⌘O", blocked: () => frontData()?.selectedFile !== "true", action: () => dispatchFinderAction("open") },
    { label: t("menu.file.closeWindow"), shortcut: "⌘W", action: onCloseWindow },
    { label: "", separator: true },
    { label: t("menu.file.getInfo"), shortcut: "⌘I", blocked: () => frontData()?.selectedFile !== "true", action: () => dispatchFinderAction("getInfo") },
    { label: "", separator: true },
    { label: t("menu.file.moveToTrash"), shortcut: "⌘⌫", blocked: () => frontData()?.canTrash !== "true", action: () => dispatchFinderAction("trash") },
  ];
  const fallbackFileMenu: MenuItem[] = [
    { label: t("menu.file.newFinderWindow"), shortcut: "⌘N", action: onNewFinderWindow },
    { label: t("menu.file.closeWindow"), shortcut: "⌘W", action: onCloseWindow },
  ];
  const fileMenuItems: MenuItem[] = isFinder
    ? finderFileMenu
    : ((activeAppId ? specToItems(appSpec?.file, activeAppId, t) : null)) ?? fallbackFileMenu;

  // ── Edit menu ──────────────────────────────────────────────────────────
  const fallbackEditMenu: MenuItem[] = [
    { label: t("menu.edit.undo"), shortcut: "⌘Z", disabled: true },
    { label: t("menu.edit.redo"), shortcut: "⇧⌘Z", disabled: true },
    { label: "", separator: true },
    { label: t("menu.edit.cut"), shortcut: "⌘X", disabled: true },
    { label: t("menu.edit.copy"), shortcut: "⌘C", disabled: true },
    { label: t("menu.edit.paste"), shortcut: "⌘V", disabled: true },
    { label: t("menu.edit.selectAll"), shortcut: "⌘A", disabled: true },
    { label: "", separator: true },
    { label: t("menu.edit.find"), shortcut: "⌘F", disabled: activeAppId !== "finder", action: () => dispatchFinderAction("find") },
  ];
  const editMenuItems: MenuItem[] = isFinder
    ? fallbackEditMenu
    : ((activeAppId ? specToItems(appSpec?.edit, activeAppId, t) : null)) ?? fallbackEditMenu;

  // ── View menu ──────────────────────────────────────────────────────────
  const finderViewMenu: MenuItem[] = [
    { label: t("menu.view.asIcons"), shortcut: "⌘1", action: () => dispatchFinderAction("setView", { view: "icons" }) },
    { label: t("menu.view.asList"), shortcut: "⌘2", action: () => dispatchFinderAction("setView", { view: "list" }) },
    { label: t("menu.view.asColumns"), shortcut: "⌘3", disabled: true },
    { label: t("menu.view.asGallery"), shortcut: "⌘4", disabled: true },
    { label: "", separator: true },
    { label: finder?.sidebar === "true" ? (zh ? "隐藏边栏" : "Hide Sidebar") : t("menu.view.showSidebar"), shortcut: "⌥⌘S", action: () => dispatchFinderAction("sidebar") },
    { label: t("menu.view.showPreview"), shortcut: "⇧⌘P", disabled: true },
    { label: "", separator: true },
    { label: t("menu.view.showPathBar"), shortcut: "⌥⌘P", disabled: true },
    { label: finder?.status === "true" ? (zh ? "隐藏状态栏" : "Hide Status Bar") : t("menu.view.showStatusBar"), action: () => dispatchFinderAction("status") },
  ];
  const fallbackViewMenu: MenuItem[] = [
    { label: t("menu.view.showSidebar"), shortcut: "⌥⌘S", disabled: true },
  ];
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
    { label: t("menu.go.recents"), shortcut: "⇧⌘F", disabled: true },
    { label: t("menu.go.documents"), shortcut: "⇧⌘O", action: () => dispatchFinderAction("navigate", { path: "/Users/guest/Documents" }) },
    { label: t("menu.go.desktop"), shortcut: "⇧⌘D", action: () => dispatchFinderAction("navigate", { path: "/Users/guest/Desktop" }) },
    { label: t("menu.go.downloads"), shortcut: "⌥⌘L", action: () => dispatchFinderAction("navigate", { path: "/Users/guest/Downloads" }) },
    { label: t("menu.go.home"), shortcut: "⇧⌘H", action: () => dispatchFinderAction("navigate", {path: "/Users/guest"}) },
    { label: "", separator: true },
    { label: t("menu.go.goToFolder"), shortcut: "⇧⌘G", disabled: true },
    ...launchpadGoEntry,
  ] : [
    { label: t("menu.go.back"), shortcut: "⌘[" },
    { label: t("menu.go.forward"), shortcut: "⌘]" },
    { label: t("menu.go.enclosingFolder"), shortcut: "⌘↑" },
    { label: "", separator: true },
    { label: t("menu.go.recents"), shortcut: "⇧⌘F" },
    { label: t("menu.go.documents"), shortcut: "⇧⌘O" },
    { label: t("menu.go.desktop"), shortcut: "⇧⌘D" },
    { label: t("menu.go.downloads"), shortcut: "⌥⌘L" },
    { label: t("menu.go.home"), shortcut: "⇧⌘H" },
    { label: "", separator: true },
    { label: t("menu.go.goToFolder"), shortcut: "⇧⌘G" },
    ...launchpadGoEntry,
  ];

  // Mission Control is shared by all apps' Window menu — same as macOS where
  // it lives under the universal Window menu regardless of focused app.
  const missionControlEntry: MenuItem[] = onShowMissionControl
    ? [
        { label: "", separator: true },
        { label: t("dock.missionControl"), shortcut: "F3", action: onShowMissionControl },
      ]
    : [];

  const windowMenuItems: MenuItem[] = [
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
    { label: t("menu.help.macosHelp"), disabled: isFinder },
    { label: "", separator: true },
    { label: t("menu.help.whatsNew"), disabled: isFinder },
    { label: t("menu.help.newToMac"), disabled: isFinder },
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
    menuMap.View = [0,1,2,3].map(level => ({
      label: level ? (zh ? "第 " + level + " 关" : "Stage " + level) : (zh ? "经典" : "Classic"),
      action: () => dispatchAppMenuAction(activeAppId, "stage", { level }),
    }));
  }

  useEffect(() => {
    function activate(e: KeyboardEvent) {
      if (e.defaultPrevented || !e.metaKey || e.ctrlKey || e.repeat ||
          document.querySelector("[data-overlay],[role=dialog]")) return;
      if (["w","q","c","v","backspace","delete"].includes(e.key.toLowerCase())) return;
      const key = ({ ArrowUp: "↑", "-": "−", "=": "+" } as Record<string,string>)[e.key] || e.key.toUpperCase();
      const shortcut = (e.altKey ? "⌥" : "") + (e.shiftKey && key !== "+" ? "⇧" : "") + "⌘" + key;
      const item = Object.values(menuMap).flat().find(i => i.shortcut === shortcut && i.action && !i.disabled && !i.blocked?.());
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
      className="system-bar fixed top-0 left-0 right-0 h-7 z-[9999] flex items-center justify-between"
    >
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
                { label: t("menu.app.about", { name: localizedAppName }), disabled: true },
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
