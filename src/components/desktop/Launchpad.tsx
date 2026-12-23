"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { dockAppItems, type DockAppItem } from "@/components/dock/Dock";
import { useSystem, useT } from "@/contexts/SystemContext";
import { withBase } from "@/lib/paths";

const home = ["finder","safari","projects","photos","music","notes","calendar","weather","maps","clock","settings","arcade"];
const folders = [
  { en:"Productivity", zh:"效率工具", ids:["word","textedit","preview","calculator","freeform"] },
  { en:"Developer", zh:"开发工具", ids:["terminal","vscode"] },
  { en:"Games", zh:"游戏", ids:["game2048","minesweeper","snake","tetris"] },
];
const byId = new Map(dockAppItems.map(app => [app.appId,app]));
const grouped = new Set(folders.flatMap(folder => folder.ids));

interface LaunchpadProps {
  /** Called when the user picks an app or asks to dismiss without picking. */
  onClose: () => void;
  onLaunchApp: (appId: string, meta?: Record<string, string>) => void;
}

/**
 * macOS Launchpad — full-screen overlay grid of every app, with a search box
 * up top. Open on F4 / Dock click; close on Esc, click-outside, or app launch.
 *
 * Search always covers the entire catalog, including folders.
 *
 * Animation: scale-up + fade-in on open (~280ms), scale-down + fade-out on
 * close (~200ms). Uses an internal `closing` flag so we can run the exit
 * animation before unmounting from the parent.
 */
export function Launchpad({ onClose, onLaunchApp }: LaunchpadProps) {
  const t = useT();
  const {lang,prefs} = useSystem();
  const [folder,setFolder] = useState<typeof folders[number] | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const title = (item: typeof folders[number]) => lang === "zh" ? item.zh : item.en;
  useEffect(() => {
    if (!folder || !panel.current) return;
    panel.current.scrollTop = 0;
    panel.current.querySelector("button")?.focus({preventScroll:true});
    if (prefs.reduceMotion || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const opening = panel.current.animate([{opacity:.25,transform:"scale(.91)"},{opacity:1,transform:"scale(1)"}],
      {duration:220,easing:"cubic-bezier(.22,1,.36,1)"});
    return () => opening.cancel();
  },[folder,prefs.reduceMotion]);
  function back() {
    setFolder(null);
    inputRef.current?.focus();
  }
  const [query, setQuery] = useState("");
  const [closing, setClosing] = useState(false);
  const [mounted, setMounted] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Trigger enter animation one tick after mount so the `from` styles apply
  // first. Without this, the transition has nothing to animate from.
  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // onClose can be an inline arrow from the parent; stash it in a ref so the
  // ESC effect doesn't have to depend on it (and so beginClose stays stable
  // across re-renders).
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  const beginClose = useCallback(() => {
    if (document.documentElement.dataset.reduceMotion === "true" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onCloseRef.current();
      return;
    }
    setClosing(true);
  }, []);

  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(() => onCloseRef.current(), 300);
    return () => window.clearTimeout(timer);
  }, [closing]);

  // ESC closes; F4 also closes (so the open-via-F4 / close-via-F4 round-trip
  // uses this animated exit path instead of being unmounted instantly by the
  // Desktop-level toggle).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.isComposing) return;
      if (e.key === "Escape" && folder) {
        e.preventDefault();
        back();
        return;
      }
      if (e.key === "Escape" || e.key === "F4") {
        e.preventDefault();
        beginClose();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [beginClose,folder]);

  function pick(appId: string) {
    onLaunchApp(appId);
    beginClose();
  }

  const apps = useMemo<DockAppItem[]>(() => {
    const q = query.trim().toLowerCase();
    if (folder) return folder.ids.map(id => byId.get(id)!);
    if (!q) return [
      ...home.map(id => byId.get(id)!),
      ...dockAppItems.filter(app => !grouped.has(app.appId) && !home.includes(app.appId)),
    ];
    return dockAppItems.filter((a) => {
      const localized = t(a.nameKey).toLowerCase();
      return localized.includes(q) || a.appId.includes(q) || (a.appId === "music" && "spotify".includes(q));
    });
  }, [query, t, folder]);

  return (
    <div
      className="launch-surface fixed inset-0" role="dialog" aria-label={t("dock.launchpad")}
      // z-stack target (high → low): LoginScreen 100000, ContextMenu /
      // AboutThisMac 99999, Spotlight 99990, Launchpad 10001 (here),
      // MenuBar popup 10000, MenuBar bar 9999, Dock 9998. So Launchpad covers
      // Dock + MenuBar (matching real macOS full-screen Launchpad), but the
      // lock screen / Spotlight / context menus all still beat it.
      style={{
        zIndex: 10001,
        opacity: closing ? 0 : mounted ? 1 : 0,
        backdropFilter: "blur(28px) saturate(160%)",
        WebkitBackdropFilter: "blur(28px) saturate(160%)",
        background: "rgba(0, 0, 0, 0.18)",
        transition:
          "opacity 0.24s cubic-bezier(0.4, 0, 0.2, 1)",
      }}
      onMouseDown={(e) => {
        // Click on the backdrop (not bubbled from an inner element) → close.
        if (e.target === e.currentTarget) { if (folder) back(); else beginClose(); }
      }}
    >
      {/* Search box at the top */}
      <div
        className="absolute left-1/2 flex items-center gap-2 px-4 select-none"
        style={{
          top: "min(64px, 8dvh)",
          transform: `translateX(-50%) scale(${closing ? 0.96 : mounted ? 1 : 0.96})`,
          width: "min(320px, 90vw)",
          height: 40,
          borderRadius: 12,
          background: "rgba(255,255,255,0.16)",
          backdropFilter: "blur(20px) saturate(180%)",
          WebkitBackdropFilter: "blur(20px) saturate(180%)",
          border: "1px solid rgba(255,255,255,0.20)",
          opacity: closing ? 0 : mounted ? 1 : 0,
          transition:
            "opacity 0.24s cubic-bezier(0.4, 0, 0.2, 1), transform 0.24s cubic-bezier(0.32, 0.72, 0, 1.0)",
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="2.5" strokeLinecap="round">
          <circle cx="11" cy="11" r="8" />
          <path d="M21 21l-4.35-4.35" />
        </svg>
        <input
          ref={inputRef}
          value={query}
          onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing && apps.length) pick(apps[0].appId); }}
          onChange={(e) => { setFolder(null); setQuery(e.target.value); }}
          placeholder={t("launchpad.searchPlaceholder")}
          className="flex-1 bg-transparent outline-none border-none text-[14px]"
          style={{ color: "white", caretColor: "white" }}
          spellCheck={false}
          autoComplete="off"
          aria-label={t("launchpad.searchPlaceholder")}
        />
      </div>

      {/* App grid */}
      <div
        ref={panel}
        role="group"
        aria-label={folder ? title(folder) : t("dock.launchpad")}
        className="absolute inset-x-0 grid justify-center"
        style={{
          top: "min(140px, 25dvh)",
          gridTemplateColumns: folder ? `repeat(${folder.ids.length},minmax(90px,1fr))` : "repeat(6,minmax(90px,1fr))",
          maxWidth: 780, marginInline: "auto", bottom: 12, overflowY: "auto", alignContent: "start",
          gap: "24px clamp(10px, 2vw, 30px)",
          justifyContent: "center",
          padding: "6px 18px 24px",
          ...(folder && {
            maxWidth: folder.ids.length*126+44, height:"fit-content", maxHeight:"calc(75dvh - 16px)",
            padding:"22px 28px 32px", borderRadius:32, border:"1px solid #ffffff45",
            background:"linear-gradient(135deg,#ffffff25,#26344e38)", boxShadow:"inset 0 1px 0 #ffffff30,0 16px 64px #08142730",
          }),
          transform: `scale(${closing ? 1.08 : mounted ? 1 : 0.92})`,
          opacity: closing ? 0 : mounted ? 1 : 0,
          transformOrigin: "center top",
          transition:
            "opacity 0.28s cubic-bezier(0.4, 0, 0.2, 1), transform 0.28s cubic-bezier(0.32, 0.72, 0, 1.0)",
        }}
      >
        {folder && (
          <div className="col-span-full relative flex items-center justify-center text-white">
            <button onClick={back} type="button" className="absolute left-0 rounded-full bg-white/15 w-9 h-9 cursor-pointer hover:bg-white/25"
              aria-label={lang === "zh" ? "返回全部应用" : "All apps"}>
              <svg aria-hidden viewBox="0 0 20 20" width="20" height="20" className="mx-auto">
                <path d="M12 4 6 10l6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>
            <strong className="text-xl font-medium">{title(folder)}</strong>
          </div>
        )}
        {apps.map((app) => (
          <LaunchpadIcon
            key={app.appId}
            app={app}
            label={app.appId === "music" ? "Spotify" : t(app.nameKey)}
            onClick={() => pick(app.appId)}
          />
        ))}
        {!folder && !query.trim() && (
          <div className="col-span-full grid grid-cols-3 mx-auto" style={{width:"min(100%, 372px)",gap:20}}>
          {folders.map(group => (
          <button key={group.en} type="button" title={title(group)} onClick={() => setFolder(group)}
            className="flex flex-col items-center gap-1.5 text-white cursor-pointer">
            <span aria-hidden className="grid grid-cols-2 grid-rows-2 gap-1 p-2.5 transition-transform hover:scale-105"
              style={{width:78,height:78,borderRadius:20,background:"linear-gradient(145deg,#ffffff55,#ffffff1a)",
                border:"1px solid #ffffff55",boxShadow:"inset 0 1px 0 #ffffff44,0 5px 16px #07152a22"}}>
              {group.ids.slice(0,4).map(id => <span key={id} className="flex min-w-0 min-h-0">{byId.get(id)?.svgIcon}</span>)}
            </span>
            <span style={{fontSize:12,fontWeight:500,textShadow:"0 1px 3px #0008"}}>{title(group)}</span>
          </button>
          ))}
          </div>
        )}
        {apps.length === 0 && (
          <div
            className="col-span-full text-center select-none"
            style={{ color: "rgba(255,255,255,0.55)", fontSize: 14, padding: "60px 0" }}
          >
            {t("launchpad.noResults")}
          </div>
        )}
      </div>
    </div>
  );
}

interface LaunchpadIconProps {
  app: DockAppItem;
  label: string;
  onClick: () => void;
}

function LaunchpadIcon({ app, label, onClick }: LaunchpadIconProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center gap-1.5 cursor-pointer focus-visible:outline-2"
      style={{ background: "transparent", border: "none", padding: 0 }}
      title={label}
    >
      <div
        className="flex items-center justify-center"
        style={{
          width: 78,
          height: 78,
          borderRadius: 18,
          background: app.svgIcon
            ? "linear-gradient(135deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0.04) 100%)"
            : "transparent",
          border: app.svgIcon ? "1px solid rgba(255,255,255,0.10)" : "none",
          overflow: "hidden",
          // Subtle lift on hover — applied via inline style so we don't need
          // a separate stylesheet rule for this single component.
          transition: "transform 0.15s cubic-bezier(0.22, 1, 0.36, 1)",
        }}
        onMouseEnter={(e) => {
          (e.currentTarget as HTMLDivElement).style.transform = "scale(1.08)";
        }}
        onMouseLeave={(e) => {
          (e.currentTarget as HTMLDivElement).style.transform = "scale(1)";
        }}
      >
        {app.icon ? (
          <Image
            src={withBase(`/System/Icons/96x96/${app.icon}`)}
            alt=""
            width={78}
            height={78}
            style={{ objectFit: "cover" }}
            draggable={false}
            unoptimized
          />
        ) : (
          <div
            className="flex items-center justify-center"
            style={{ width: 56, height: 56, color: "white" }}
          >
            {app.svgIcon}
          </div>
        )}
      </div>
      <span
        className="select-none"
        style={{
          color: "white",
          fontSize: 12,
          fontWeight: 500,
          textShadow: "0 1px 3px rgba(0,0,0,0.5)",
          maxWidth: 100,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }}
      >
        {label}
      </span>
    </button>
  );
}
