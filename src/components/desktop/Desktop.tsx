"use client";

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
const loadMobileHome = () => import("./MobileHome");
const MobileHome = lazy(() => loadMobileHome().then(m => ({default: m.MobileHome})));
const loadMenuBar = () => import("@/components/menubar/MenuBar");
const MenuBar = lazy(() => loadMenuBar().then(m => ({default: m.MenuBar})));
import { Dock } from "@/components/dock/Dock";
import { Window } from "@/components/window/Window";
import { Wallpaper } from "@/components/desktop/Wallpaper";
const loadDesktopGrid = () => import("@/components/desktop/DesktopGrid");
const DesktopGrid = lazy(() => loadDesktopGrid().then(m => ({default: m.DesktopGrid})));
const loadDesktopWidgets = () => import("@/components/desktop/DesktopWidgets");
const DesktopWidgets = lazy(() => loadDesktopWidgets().then(m => ({default: m.DesktopWidgets})));
const Spotlight = lazy(() => import("@/components/menubar/Spotlight").then(m => ({default: m.Spotlight})));
import {
  WindowManagerProvider,
  useWindowManager,
} from "@/contexts/WindowManagerContext";
import { ProcessProvider, useProcesses } from "@/contexts/ProcessContext";
import { FileSystemProvider } from "@/contexts/FileSystemContext";
import { SystemProvider, useSystem, useT } from "@/contexts/SystemContext";
import { getApp } from "@/apps/registry";
const AboutThisMac = lazy(() => import("@/components/desktop/AboutThisMac").then(m => ({default: m.AboutThisMac})));
import { LoginScreen } from "@/components/desktop/LoginScreen";
const Launchpad = lazy(() => import("@/components/desktop/Launchpad").then(m => ({default: m.Launchpad})));
const MissionControl = lazy(() => import("@/components/desktop/MissionControl").then(m => ({default: m.MissionControl})));

const LOGIN_SESSION_KEY = "k4rto_unlocked";
const FIRST_SCREEN_SESSION_KEY = "k4rto_first_screen_ready";

function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center h-full">
      <div
        className="w-6 h-6 rounded-full border-2 border-t-transparent animate-spin"
        style={{ borderColor: "rgba(0,0,0,0.15)", borderTopColor: "transparent" }}
      />
    </div>
  );
}

function DesktopContent() {
  const { state, dispatch, closeWindow } = useWindowManager();
  const [mobile,setMobile] = useState(false);
  useEffect(()=>{
    const media=matchMedia("(max-width: 760px), (max-height: 500px) and (pointer: coarse)");
    const sync=()=>setMobile(media.matches);
    sync();
    // Warm only the current form factor once the lock screen has mounted.
    const ready = media.matches ? loadMobileHome() :
      Promise.all([loadMenuBar(), loadDesktopGrid(), loadDesktopWidgets()]);
    void ready.catch(() => { /* React.lazy retries on demand. */ });
    media.addEventListener("change",sync);
    return ()=>media.removeEventListener("change",sync);
  },[]);
  const { launch: startApp, kill, getProcessByWindowId } = useProcesses();
  const launch = useCallback((appId:string,meta?:Record<string,string>)=>{
    if (mobile && !meta) {
      const existing = state.windowOrder.findLast(id=>state.windows.get(id)?.appId===appId);
      if (existing) {
        if (state.windows.get(existing)?.status==="minimized") dispatch({type:"RESTORE_WINDOW",id:existing});
        dispatch({type:"FOCUS_WINDOW",id:existing});
        return existing;
      }
    }
    const id = startApp(appId,meta);
    if (id && state.windows.get(id)?.status==="minimized") dispatch({type:"RESTORE_WINDOW",id});
    return id;
  },[startApp,state.windows,state.windowOrder,dispatch,mobile]);
  const { lang, setLang, prefs } = useSystem();
  const t = useT();
  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [launchpadOpen, setLaunchpadOpen] = useState(false);
  const [missionControlOpen, setMissionControlOpen] = useState(false);
  const [showAboutThisMac, setShowAboutThisMac] = useState(false);

  // Start with just the wallpaper and lock screen. Once mounted, keep apps alive on re-lock.
  const [screen, setScreen] = useState<"initial" | "locked" | "opening" | "desktop">("initial");
  const locked = screen !== "desktop";
  useEffect(() => {
    try {
      if (sessionStorage.getItem(LOGIN_SESSION_KEY) === "1") setScreen("desktop");
    } catch {
      setScreen("desktop");
    }
  }, []);
  const unlock = useCallback(() => {
    try { sessionStorage.setItem(LOGIN_SESSION_KEY, "1"); } catch {}
    setScreen("desktop");
    window.dispatchEvent(new Event("os:chime"));
  }, []);

  // Apple-menu power actions. "Sleep" and "Shut Down" drop the display to
  // black (powerState overlay below); waking from sleep lands on the lock
  // screen, like a real Mac with "require password after sleep" on. Restart
  // reloads the page — the boot lands on the lock screen because we clear the
  // session flag first. Lock Screen / Log Out reuse the same lock flow.
  const [powerState, setPowerState] = useState<null | "sleep" | "off">(null);
  const lock = useCallback(() => {
    try { sessionStorage.removeItem(LOGIN_SESSION_KEY); } catch {}
    setScreen("locked");
  }, []);
  const restart = useCallback(() => {
    try { sessionStorage.removeItem(LOGIN_SESSION_KEY); } catch {}
    window.location.reload();
  }, []);
  const wakeFromSleep = useCallback(() => {
    setPowerState(null);
    lock();
  }, [lock]);

  // While asleep, any keypress wakes the machine (clicks are handled by the
  // overlay itself). Shut-down ignores keys — you press the "power button"
  // (click) to boot.
  useEffect(() => {
    if (powerState !== "sleep") return;
    const onKey = (e: KeyboardEvent) => { e.preventDefault(); wakeFromSleep(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [powerState, wakeFromSleep]);

  const finderStarted = useRef(false);
  useEffect(() => {
    if (locked || finderStarted.current || state.windowOrder.length > 0) return;
    if (!prefs.autoFinder || window.innerWidth < 1280) return;
    try {
      if (sessionStorage.getItem(FIRST_SCREEN_SESSION_KEY) === "1") return;
    } catch {
      // If sessionStorage is unavailable, still show the curated first screen.
    }
    const timer = window.setTimeout(() => {
      finderStarted.current = true;
      try { sessionStorage.setItem(FIRST_SCREEN_SESSION_KEY, "1"); } catch {}
      launch("finder", { initialPath: "/Users/guest/K4RTO" });
    }, 260);
    return () => window.clearTimeout(timer);
  }, [launch, locked, state.windowOrder.length, prefs.autoFinder]);

  const focusedWindowId = state.windowOrder.findLast(id => state.windows.get(id)?.status !== "minimized");
  const focusedProcess = focusedWindowId
    ? getProcessByWindowId(focusedWindowId)
    : null;
  const focusedApp = focusedProcess ? getApp(focusedProcess.appId) : null;
  // Prefer the localized dock name (dock.<appId>) so the menubar app indicator
  // matches the dock label. Fall back to the registry's English name if the
  // app isn't dock-registered (shouldn't happen for known apps), and "Finder"
  // when no window is focused (matches macOS behavior).
  const activeAppId = focusedProcess?.appId ?? null;
  const activeAppName = activeAppId
    ? t(`dock.${activeAppId}`) || focusedApp?.name || "Finder"
    : t("dock.finder");

  useEffect(()=>{
    function about(){ setShowAboutThisMac(true); }
    function visibility(){ if (prefs.lockOnHide && document.hidden && !locked) lock(); }
    window.addEventListener("desktopAbout",about);
    document.addEventListener("visibilitychange",visibility);
    return ()=>{window.removeEventListener("desktopAbout",about);document.removeEventListener("visibilitychange",visibility);};
  },[prefs.lockOnHide,locked,lock]);
  useEffect(()=>{
    if (locked || !prefs.autoFinder || window.innerWidth < 1280) return;
    if (!finderStarted.current) void import("@/apps/finder/Finder").catch(()=>{});
  },[locked,prefs.autoFinder]);
  // Keyboard shortcuts
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      // While the lock screen is up, swallow everything. LoginScreen has its
      // own key listener that unlocks on any key; we don't want F4 / F3 /
      // ⌘Space to also pop overlays open underneath, leaving the user on a
      // desktop that's already cluttered the moment they unlock.
      if (locked || e.defaultPrevented || document.querySelector("dialog[open]")) return;
      // Escape can arrive before the lazy overlay installs its key handler.
      if (e.key === "Escape" && !spotlightOpen && (launchpadOpen || missionControlOpen)
          && !document.querySelector(".launch-surface, .mission-surface")) {
        e.preventDefault();
        setLaunchpadOpen(false);
        setMissionControlOpen(false);
        return;
      }
      // F4 opens Launchpad. Closing is handled inside Launchpad itself (so
      // it can run the exit animation cleanly); we only fire the open path
      // here when it isn't already showing. Mutually exclusive with
      // Mission Control — if MC is open, dismiss it first (no animation;
      // Launchpad's open animation covers the gap cleanly).
      if ((e.ctrlKey || e.metaKey) && e.code === "Backquote" && !spotlightOpen && !launchpadOpen && !missionControlOpen) {
        const visible=state.windowOrder.filter(id=>state.windows.get(id)?.status!=="minimized");
        if(visible.length>1){e.preventDefault();dispatch({type:"FOCUS_WINDOW",id:visible[e.shiftKey?visible.length-2:0]});}
        return;
      }
      if (e.key === "F4") {
        e.preventDefault();
        setMissionControlOpen(false);
        setLaunchpadOpen((open) => open ? open : true);
        return;
      }
      // F3 opens Mission Control. Same mutual-exclusion treatment.
      // Caveat: real macOS intercepts F3 at the OS level for the system
      // Mission Control, so this key won't reach the browser there. The
      // Dock now carries a Mission Control icon as the reliable trigger;
      // F3 is best-effort for Linux/Windows.
      if (e.key === "F3") {
        e.preventDefault();
        setLaunchpadOpen(false);
        setMissionControlOpen((open) => open ? open : true);
        return;
      }
      if (document.documentElement.dataset.spotlightKeys !== "false" && e.metaKey && (e.key === " ")) {
        e.preventDefault();
        setSpotlightOpen(v => !v);
        return;
      }
      if (launchpadOpen || spotlightOpen || missionControlOpen || showAboutThisMac || powerState !== null ||
          document.querySelector(".menu-list,.window-glass-frame[data-front=true] [role=dialog]")) return;
      // Window snap shortcuts: Ctrl+Alt+Arrow snaps the focused window to a
      // half / full / restored position. Matches the macOS "Move Window to
      // Left/Right Side" menu entries (which on real macOS use Ctrl+Opt+arrow
      // by default). Decoupled from the metaKey block below so the modifier
      // chord doesn't accidentally fall through to ⌘+W / ⌘+Q.
      if (e.ctrlKey && e.altKey && focusedWindowId && !e.metaKey && !e.shiftKey) {
        const MENU_BAR = 28;
        const DOCK_RESERVE = 106;
        const w = window.innerWidth;
        const h = window.innerHeight;
        const halfW = Math.floor(w / 2);
        const contentH = h - MENU_BAR - DOCK_RESERVE;
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          dispatch({ type: "RESIZE_WINDOW", id: focusedWindowId, rect: { x: 0, y: MENU_BAR, width: halfW, height: contentH } });
          return;
        }
        if (e.key === "ArrowRight") {
          e.preventDefault();
          dispatch({ type: "RESIZE_WINDOW", id: focusedWindowId, rect: { x: w - halfW, y: MENU_BAR, width: halfW, height: contentH } });
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          dispatch({ type: "MAXIMIZE_WINDOW", id: focusedWindowId });
          return;
        }
        if (e.key === "ArrowDown") {
          e.preventDefault();
          dispatch({ type: "RESTORE_WINDOW", id: focusedWindowId });
          return;
        }
      }
      if (!e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || document.querySelector(".search-panel")) return;
      if (focusedProcess?.appId !== "safari" && (e.key === "w" || e.key === "W")) {
        e.preventDefault();
        if (focusedProcess) kill(focusedProcess.id);
        else if (focusedWindowId) closeWindow(focusedWindowId);
      }
      if (e.key === "q" || e.key === "Q") {
        e.preventDefault();
        if (focusedProcess) kill(focusedProcess.id);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [state, focusedWindowId, focusedProcess, closeWindow, kill, locked, dispatch, launchpadOpen, spotlightOpen, missionControlOpen, showAboutThisMac, powerState]);

  return (
    <div className="relative w-screen h-dvh overflow-hidden"
      data-overlay={locked || launchpadOpen || spotlightOpen || missionControlOpen || showAboutThisMac || powerState !== null || undefined}>
      <Wallpaper />
      <Suspense fallback={<LoadingSpinner />}>
      {screen !== "initial" && (
        <div inert={locked} className={screen === "locked" ? "invisible" : "contents"}>
          {mobile ? <MobileHome open={launch} search={()=>setSpotlightOpen(true)} inactive={!!focusedWindowId}/> : <>
          <MenuBar
            onRecentApp={launch}
            activeAppName={activeAppName}
            activeAppId={activeAppId}
            inputMethod={lang}
            onToggleInputMethod={() => setLang(lang === "en" ? "zh" : "en")}
            onSpotlight={() => setSpotlightOpen(true)}
            onNewFinderWindow={() => launch("finder")}
            onCalendar={() => launch("calendar")}
            onSnap={focusedWindowId && focusedApp?.resizable !== false ? right => {
              const width = Math.floor(window.innerWidth / 2);
              if (state.windows.get(focusedWindowId)?.status === "maximized") dispatch({type:"RESTORE_WINDOW", id:focusedWindowId});
              dispatch({type:"RESIZE_WINDOW", id:focusedWindowId, rect:{
                x: right ? window.innerWidth - width : 0, y:28, width, height:window.innerHeight - 134,
              }});
            } : undefined}
            onCloseWindow={focusedProcess ? () => kill(focusedProcess.id) : undefined}
            onMinimizeWindow={focusedWindowId ? () => { if (focusedWindowId) dispatch({ type: "MINIMIZE_WINDOW", id: focusedWindowId }); } : undefined}
            onZoomWindow={focusedWindowId && focusedApp?.resizable !== false ? () => dispatch({
              type: state.windows.get(focusedWindowId)?.status === "maximized" ? "RESTORE_WINDOW" : "MAXIMIZE_WINDOW", id: focusedWindowId
            }) : undefined}
            onAboutThisMac={() => setShowAboutThisMac(true)}
            onSystemSettings={() => launch("settings")}
            onQuitApp={focusedWindowId ? () => { if (focusedProcess) kill(focusedProcess.id); } : undefined}
            onHideApp={focusedWindowId ? () => { if (focusedWindowId) dispatch({ type: "MINIMIZE_WINDOW", id: focusedWindowId }); } : undefined}
            onHideOthers={Array.from(state.windows.values()).some(w => w.id !== focusedWindowId && w.status !== "minimized") ? () => {
              Array.from(state.windows.values())
                .filter(w => w.id !== focusedWindowId && w.status !== "minimized")
                .forEach(w => dispatch({ type: "MINIMIZE_WINDOW", id: w.id }));
            } : undefined}
            onShowAll={Array.from(state.windows.values()).some(w => w.status === "minimized") ? () => {
              Array.from(state.windows.values())
                .filter(w => w.status === "minimized")
                .forEach(w => dispatch({ type: "RESTORE_WINDOW", id: w.id }));
            } : undefined}
            onShowLaunchpad={() => {
              setMissionControlOpen(false);
              setLaunchpadOpen(true);
            }}
            onShowMissionControl={() => {
              setLaunchpadOpen(false);
              setMissionControlOpen(true);
            }}
            onLockScreen={lock}
            onLogOut={lock}
            onSleep={() => setPowerState("sleep")}
            onRestart={restart}
            onShutDown={() => setPowerState("off")}
          />

          {/* Desktop icons + right-click */}
          <DesktopGrid onLaunchApp={launch} />
          {prefs.widgets && !prefs.focus && <DesktopWidgets onProjects={()=>launch("projects")} />}
          </>}

          {/* Window Layer */}
          {Array.from(state.windows.values()).map((ws) => {
            const process = getProcessByWindowId(ws.id);
            const app = process ? getApp(process.appId) : null;
            const AppComponent = app?.component;

            return (
              <Window mobile={mobile} key={ws.id} windowState={ws}>
                <Suspense fallback={<LoadingSpinner />}>
                  {AppComponent && process ? (
                    <AppComponent windowId={ws.id} processId={process.id} meta={ws.meta} />
                  ) : (
                    <div className="flex items-center justify-center h-full text-black/40 text-sm">
                      {ws.title}
                    </div>
                  )}
                </Suspense>
              </Window>
            );
          })}

          {!mobile && <Dock
            onLaunchApp={launch}
            onShowLaunchpad={() => {
              setMissionControlOpen(false);
              setLaunchpadOpen(true);
            }}
            onShowMissionControl={() => {
              setLaunchpadOpen(false);
              setMissionControlOpen(true);
            }}
          />}

          {/* About This Mac */}
          <Suspense fallback={null}>
          {showAboutThisMac && (
            <AboutThisMac onClose={() => setShowAboutThisMac(false)} />
          )}

          {/* Spotlight */}
          {spotlightOpen && (
            <Spotlight onClose={() => setSpotlightOpen(false)} onLaunchApp={launch} />
          )}

          {/* Launchpad — full-screen app grid. Sits above windows + dock but
              below the lock screen. */}
          {launchpadOpen && (
            <Launchpad
              onClose={() => setLaunchpadOpen(false)}
              onLaunchApp={launch}
            />
          )}

          {/* Mission Control — full-screen window-tile grid. Same z-tier as
              Launchpad (they're mutually exclusive in practice). */}
          {missionControlOpen && (
            <MissionControl onClose={() => setMissionControlOpen(false)} />
          )}
          </Suspense>
        </div>
      )}

      </Suspense>
      {/* Lock screen — sits above everything until unlocked */}
      {locked && <LoginScreen onOpening={() => setScreen("opening")} onUnlock={unlock} />}

      {/* Power overlay — black screen for Sleep / Shut Down. Sits above even
          the lock screen (a sleeping display shows nothing). Sleep wakes on
          click or any key (key listener in the effect above) onto the lock
          screen; Shut Down boots on click via a full reload. */}
      {powerState !== null && (
        <div
          className="fixed inset-0 bg-black"
          style={{ zIndex: 100001, animation: "fadeIn 0.6s ease-out" }}
          onClick={powerState === "sleep" ? wakeFromSleep : restart}
        >
          {powerState === "off" && (
            <span
              className="absolute inset-0 flex items-center justify-center select-none"
              style={{ color: "rgba(255,255,255,0.18)", fontSize: 28 }}
              aria-hidden
            >
              ⏻
            </span>
          )}
        </div>
      )}

      <div aria-hidden className="boot-mark">K4RTO</div>
    </div>
  );
}

export function Desktop() {
  return (
    <SystemProvider>
      <FileSystemProvider>
        <WindowManagerProvider>
          <ProcessProvider>
            <DesktopContent />
          </ProcessProvider>
        </WindowManagerProvider>
      </FileSystemProvider>
    </SystemProvider>
  );
}
