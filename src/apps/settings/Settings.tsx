"use client";

import { useAppMenuListener } from "@/lib/menubar/appMenu";
import { useWindowManager } from "@/contexts/WindowManagerContext";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { AppComponentProps } from "@/apps/registry";
import { useSystem, useT } from "@/contexts/SystemContext";
import { WALLPAPER_PRESETS, isFlight } from "@/components/desktop/wallpapers";
import { WallpaperSample } from "@/components/desktop/WallpaperSample";

const ACCENT_COLOR_KEYS = [
  { color: "#007aff", labelKey: "color.blue" },
  { color: "#af52de", labelKey: "color.purple" },
  { color: "#ff2d8f", labelKey: "color.pink" },
  { color: "#ff453a", labelKey: "color.red" },
  { color: "#ff9f0a", labelKey: "color.orange" },
  { color: "#ffd60a", labelKey: "color.yellow" },
  { color: "#30d158", labelKey: "color.green" },
  { color: "#98989d", labelKey: "color.graphite" },
];

type PaneId =
  | "wifi" | "bluetooth" | "network" | "vpn" | "battery" | "general"
  | "accessibility" | "appearance" | "siri" | "desktop" | "displays"
  | "menubar" | "spotlight" | "wallpaper" | "notif" | "sound"
  | "focus" | "screenTime" | "lockScreen";

type Pane = {
  id: PaneId;
  labelKey: string;
  color: string;
  glyph: ReactNode;
  groupAfter?: boolean;
};

const dim: CSSProperties = { color: "rgba(255,255,255,0.58)" };
const cardStyle: CSSProperties = {
  backgroundColor: "rgba(255,255,255,0.055)",
  border: "1px solid rgba(255,255,255,0.055)",
  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.025)",
};

const W = {
  stroke: "white",
  fill: "none",
  strokeWidth: "2",
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

function Glyph({ children }: { children: ReactNode }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" {...W}>{children}</svg>;
}

const glyphs = {
  wifi: <Glyph><path d="M5 12.5a10.5 10.5 0 0 1 14 0" /><path d="M2 9a15 15 0 0 1 20 0" /><path d="M8.5 16a5.5 5.5 0 0 1 7 0" /><circle cx="12" cy="20" r="1.4" fill="white" stroke="none" /></Glyph>,
  bluetooth: <Glyph><path d="M7 7l10 10-5 5V2l5 5L7 17" /></Glyph>,
  network: <Glyph><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><path d="M12 3a14 14 0 0 1 0 18" /><path d="M12 3a14 14 0 0 0 0 18" /></Glyph>,
  vpn: <Glyph><path d="M4 18h16" /><path d="M12 2v16" /><path d="M6 8a6 6 0 0 1 12 0" /><path d="M8 13h8" /></Glyph>,
  battery: <Glyph><rect x="2" y="7" width="17" height="10" rx="2" /><path d="M22 12v1" /><path d="M6 11h7" /></Glyph>,
  general: <Glyph><circle cx="12" cy="12" r="3" /><path d="M19 13.5a7.8 7.8 0 0 0 0-3l2-1.5-2-3.5-2.4 1a8 8 0 0 0-2.6-1.5L13.7 2h-4l-.3 3a8 8 0 0 0-2.6 1.5l-2.4-1-2 3.5 2 1.5a7.8 7.8 0 0 0 0 3l-2 1.5 2 3.5 2.4-1A8 8 0 0 0 9.4 19l.3 3h4l.3-3a8 8 0 0 0 2.6-1.5l2.4 1 2-3.5-2-1.5Z" /></Glyph>,
  accessibility: <Glyph><circle cx="12" cy="5" r="2" /><path d="M4 10h16" /><path d="M12 8v12" /><path d="M8 14l-3 6" /><path d="M16 14l3 6" /></Glyph>,
  appearance: <Glyph><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 0 0 18Z" fill="rgba(0,0,0,0.42)" /></Glyph>,
  siri: <Glyph><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4" /><circle cx="12" cy="12" r="4" /></Glyph>,
  desktop: <Glyph><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M7 20h10M12 16v4" /></Glyph>,
  displays: <Glyph><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></Glyph>,
  menubar: <Glyph><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 9h18" /><path d="M7 14h10" /></Glyph>,
  spotlight: <Glyph><circle cx="10.8" cy="10.8" r="6.3" /><path d="M16 16l4 4" /></Glyph>,
  wallpaper: <Glyph><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="8" cy="9" r="1.5" fill="white" stroke="none" /><path d="M21 16l-5-5-8 8" /></Glyph>,
  notif: <Glyph><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M14 21a2.2 2.2 0 0 1-4 0" /></Glyph>,
  sound: <Glyph><path d="M11 5 6 9H3v6h3l5 4V5Z" fill="rgba(255,255,255,0.28)" /><path d="M15 9a4 4 0 0 1 0 6" /><path d="M18 6a8 8 0 0 1 0 12" /></Glyph>,
  focus: <Glyph><path d="M18 3a9 9 0 1 0 3 12.6 7 7 0 0 1-9.6-9.6A8.8 8.8 0 0 1 18 3Z" fill="rgba(255,255,255,0.25)" /></Glyph>,
  screenTime: <Glyph><path d="M12 6v6l4 2" /><circle cx="12" cy="12" r="9" /><path d="M7 2h10" /></Glyph>,
  lockScreen: <Glyph><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></Glyph>,
};

function IconTile({ color, children, large = false }: { color: string; children: ReactNode; large?: boolean }) {
  return (
    <div
      className="flex items-center justify-center flex-shrink-0"
      style={{
        width: large ? 76 : 30,
        height: large ? 76 : 30,
        borderRadius: large ? 20 : 8,
        background: color,
        boxShadow: "inset 0 1px 0 rgba(255,255,255,0.35), 0 2px 5px rgba(0,0,0,0.22)",
      }}
    >
      {children}
    </div>
  );
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="px-1 pb-2" style={{ ...dim, fontSize: 13, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0 }}>
      {children}
    </div>
  );
}

function SettingsCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={"rounded-[22px] overflow-hidden " + className} style={cardStyle}>
      {children}
    </div>
  );
}

function Row({
  icon,
  label,
  desc,
  children,
}: {
  icon?: ReactNode;
  label: string;
  desc?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-center min-h-[58px] px-4 gap-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
      {icon}
      <div className="min-w-0 flex-1">
        <div style={{ color: "rgba(255,255,255,0.88)", fontSize: 16, fontWeight: 600, lineHeight: 1.25 }}>{label}</div>
        {desc && <div className="mt-1 truncate" style={{ ...dim, fontSize: 13 }}>{desc}</div>}
      </div>
      {children}
    </div>
  );
}

function ContentFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex-1 overflow-y-auto" style={{ backgroundColor: "#242426" }}>
      <div className="mx-auto px-8 pb-10" style={{ maxWidth: 860 }}>
        {children}
      </div>
    </div>
  );
}

function Toolbar({ back, forward, toggle }: { back?: () => void; forward?: () => void; toggle: () => void }) {
  const t = useT();
  return (
    <div className="h-[56px] flex items-center px-5 flex-shrink-0" style={{ backgroundColor: "#242426" }}>
      <div className="flex items-center rounded-full overflow-hidden" style={{ border: "1px solid rgba(255,255,255,0.10)", backgroundColor: "rgba(255,255,255,0.035)" }}>
        <button className="px-3 text-white" onClick={toggle} aria-label={t("menu.view.showSidebar")}>◧</button>
        {["<", ">"].map((arrow, i) => (
          <button
            key={arrow}
            type="button"
            disabled={!(i ? forward : back)}
            onClick={i ? forward : back}
            className="flex items-center justify-center disabled:opacity-30"
            style={{
              width: 42,
              height: 38,
              color: "white",
              fontSize: 24,
              lineHeight: 1,
              borderLeft: i === 1 ? "1px solid rgba(255,255,255,0.09)" : "none",
            }}
            aria-label={t(i ? "menu.go.forward" : "menu.go.back")}
          >
            {arrow}
          </button>
        ))}
      </div>
    </div>
  );
}

function GeneralPane() {
  const t = useT();
  const { lang, setLang, prefs, configure } = useSystem();
  const zh = lang === "zh";
  const [storage,setStorage]=useState("");
  const actions: Record<string,ReactNode> = {
    [t("settings.about")]: <button onClick={()=>window.dispatchEvent(new Event("desktopAbout"))}>K4RTO ↗</button>,
    [t("settings.loginItems")]: <label>Finder <input type="checkbox" checked={prefs.autoFinder} onChange={e=>configure({autoFinder:e.target.checked})}/></label>,
    [t("settings.dateTime")]: <label>24 h <input type="checkbox" checked={prefs.clock24} onChange={e=>configure({clock24:e.target.checked})}/></label>,
    [t("settings.sharing")]: <button onClick={()=>window.prompt(zh?"复制网站链接":"Copy website link",location.origin)}>K4RTO ↗</button>,
    [t("settings.storage")]: <button onClick={async()=>{
      try { const {usage}=await navigator.storage.estimate(); setStorage(((usage??0)/1048576).toFixed(2)+" MB"); }
      catch {setStorage(zh?"无法读取":"Unavailable");}
    }}>{storage || (zh?"查看用量":"Check usage")}</button>,
  };
  const rows = [
    [
      { label: t("settings.about"), icon: <IconTile color="linear-gradient(#b8bac2,#8d9098)">{glyphs.desktop}</IconTile> },
      { label: t("settings.softwareUpdate"), icon: <IconTile color="linear-gradient(#bec0c8,#8f929a)">{glyphs.general}</IconTile> },
      { label: t("settings.storage"), icon: <IconTile color="linear-gradient(#c4c5ca,#93959d)">{glyphs.battery}</IconTile> },
    ],
    [
      { label: t("settings.appleCare"), icon: <IconTile color="#f5f5f7"><span style={{ color: "#ff2d55", fontSize: 18, fontWeight: 900 }}>A</span></IconTile> },
    ],
    [
      { label: t("settings.airDrop"), icon: <IconTile color="linear-gradient(135deg,#f9fbff,#e7eefb)"><Glyph><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="3" /></Glyph></IconTile> },
    ],
    [
      { label: t("settings.passwords"), icon: <IconTile color="linear-gradient(#b8bac2,#8d9098)">{glyphs.menubar}</IconTile> },
      { label: t("settings.dateTime"), icon: <IconTile color="#0a84ff">{glyphs.screenTime}</IconTile> },
      { label: t("settings.loginItems"), icon: <IconTile color="linear-gradient(#b8bac2,#8d9098)"><Glyph><path d="M6 8h12M6 12h12M6 16h12" /></Glyph></IconTile> },
      { label: t("settings.sharing"), icon: <IconTile color="linear-gradient(#d0d2d8,#a5a8b1)">{glyphs.accessibility}</IconTile> },
      { label: t("settings.startupDisk"), icon: <IconTile color="linear-gradient(#c4c5ca,#93959d)">{glyphs.battery}</IconTile> },
      { label: t("settings.timeMachine"), icon: <IconTile color="#55c8b8"><Glyph><path d="M5 12a7 7 0 1 0 2-5" /><path d="M5 4v5h5" /><path d="M12 8v5l3 2" /></Glyph></IconTile> },
    ],
    [
      { label: t("settings.deviceManagement"), icon: <IconTile color="linear-gradient(#d0d2d8,#a5a8b1)"><Glyph><path d="M6 12l4 4 8-8" /></Glyph></IconTile> },
    ],
  ];

  return (
    <ContentFrame>
      <SettingsCard className="mt-0 mb-5">
        <div className="flex flex-col items-center text-center px-8 py-9">
          <IconTile color="linear-gradient(#bfc1c9,#8c8f98)" large>{glyphs.general}</IconTile>
          <h1 className="mt-5" style={{ color: "rgba(255,255,255,0.92)", fontSize: 30, lineHeight: 1.15, fontWeight: 800 }}>
            {t("settings.general")}
          </h1>
          <p className="mt-2" style={{ ...dim, maxWidth: 560, fontSize: 16, lineHeight: 1.45, fontWeight: 600 }}>
            {t("settings.generalSubtitle")}
          </p>
        </div>
      </SettingsCard>

      <div className="space-y-4">
        <SettingsCard>
          <Row label={t("settings.language")} icon={<IconTile color="#0a84ff">{glyphs.network}</IconTile>}>
            <select className="text-white bg-zinc-700 rounded-lg p-2" value={lang} aria-label={t("settings.language")} onChange={e => setLang(e.target.value === "zh" ? "zh" : "en")}>
              <option value="en">English</option><option value="zh">简体中文</option>
            </select>
          </Row>
        </SettingsCard>
        {rows.map((group, index) => (
          <SettingsCard key={index}>
            {group.map(item => (
              <div key={item.label} aria-disabled={!actions[item.label]} title={actions[item.label]?undefined:t("menu.unsupported")} className={actions[item.label]?"":"opacity-45"}><Row icon={item.icon} label={item.label}>{actions[item.label]}</Row></div>
            ))}
          </SettingsCard>
        ))}
      </div>
    </ContentFrame>
  );
}

function AppearancePane() {
  const t = useT();
  const sys = useSystem();

  const modeKeys: Array<{ id: "light" | "dark" | "auto"; labelKey: string }> = [
    { id: "light", labelKey: "appearance.light" },
    { id: "dark", labelKey: "appearance.dark" },
    { id: "auto", labelKey: "appearance.auto" },
  ];
  const sizeKeys: Array<{ id: "small" | "medium" | "large"; labelKey: string }> = [
    { id: "small", labelKey: "appearance.small" },
    { id: "medium", labelKey: "appearance.medium" },
    { id: "large", labelKey: "appearance.large" },
  ];

  return (
    <ContentFrame>
      <h1 className="pt-1 pb-4" style={{ color: "rgba(255,255,255,0.94)", fontSize: 30, fontWeight: 800 }}>{t("settings.appearance")}</h1>

      <SectionLabel>{t("appearance.section.appearance")}</SectionLabel>
      <SettingsCard className="mb-5">
        <div className="grid" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
          {modeKeys.map((m, i) => {
            const active = sys.theme === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => sys.setTheme(m.id)}
                className="flex flex-col items-center justify-center gap-3 py-6 min-h-[124px]"
                style={{
                  borderLeft: i > 0 ? "1px solid rgba(255,255,255,0.06)" : "none",
                  boxShadow: active ? "inset 0 0 0 3px var(--accent)" : "none",
                  backgroundColor: active ? "rgba(255,255,255,0.025)" : "transparent",
                }}
              >
                <div
                  className="overflow-hidden"
                  style={{
                    width: 74,
                    height: 50,
                    borderRadius: 14,
                    border: "1px solid rgba(255,255,255,0.14)",
                    background: m.id === "light" ? "#f5f5f7" : m.id === "dark" ? "#1e1e20" : "linear-gradient(135deg,#f5f5f7 0 50%,#1e1e20 50% 100%)",
                  }}
                >
                  <div style={{ height: 14, backgroundColor: m.id === "light" ? "#e5e5ea" : m.id === "dark" ? "#2f2f32" : "rgba(255,255,255,0.2)" }} />
                </div>
                <span style={{ color: active ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.48)", fontSize: 15, fontWeight: 600 }}>
                  {t(m.labelKey)}
                </span>
              </button>
            );
          })}
        </div>
      </SettingsCard>

      <SectionLabel>{t("appearance.section.accentColor")}</SectionLabel>
      <SettingsCard className="mb-5">
        <div className="flex flex-wrap items-center gap-4 px-5 py-4">
          {ACCENT_COLOR_KEYS.map(a => {
            const active = sys.accent.toLowerCase() === a.color.toLowerCase();
            return (
              <button
                key={a.color}
                type="button"
                onClick={() => sys.setAccent(a.color)}
                title={t(a.labelKey)}
                aria-label={t(a.labelKey)}
                className="flex items-center justify-center"
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: "50%",
                  backgroundColor: a.color,
                  border: active ? "4px solid #fff" : "4px solid transparent",
                  outline: active ? `3px solid ${a.color}` : "none",
                }}
              />
            );
          })}
          <label className="flex items-center gap-2 text-xs">
            <input type="color" value={sys.accent} onChange={e => sys.setAccent(e.target.value)} />
            {sys.lang === "zh" ? "自定义" : "Custom"} · {sys.accent}
          </label>
        </div>
      </SettingsCard>

      <SectionLabel>{t("appearance.section.sidebarSize")}</SectionLabel>
      <SettingsCard className="mb-5">
        <div className="grid p-1" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
          {sizeKeys.map(s => {
            const active = sys.sidebarSize === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => sys.setSidebarSize(s.id)}
                className="h-9 rounded-[14px]"
                style={{ color: active ? "white" : "rgba(255,255,255,0.48)", backgroundColor: active ? "rgba(255,255,255,0.16)" : "transparent", fontSize: 15, fontWeight: 600 }}
              >
                {t(s.labelKey)}
              </button>
            );
          })}
        </div>
      </SettingsCard>

      <SectionLabel>{t("appearance.section.options")}</SectionLabel>
      <SettingsCard>
        <Row label={t("appearance.wallpaperTint")}><input checked={sys.prefs.tint} onChange={e=>sys.configure({tint:e.target.checked})} type="checkbox" aria-label={t("appearance.wallpaperTint")} /></Row>
        <Row label={t("appearance.showScrollBars")}>
          <select
            value={sys.prefs.alwaysScroll?"always":sys.prefs.hideScroll?"scrolling":"auto"} onChange={e=>sys.configure({alwaysScroll:e.target.value==="always",hideScroll:e.target.value==="scrolling"})} aria-label={t("appearance.showScrollBars")}
            className="outline-none rounded-[10px] px-3 h-9"
            style={{ backgroundColor: "rgba(255,255,255,0.10)", color: "rgba(255,255,255,0.84)", border: "1px solid rgba(255,255,255,0.10)", fontSize: 15 }}
          >
            <option value="auto">{t("appearance.automatically")}</option>
            <option value="scrolling">{t("appearance.whenScrolling")}</option>
            <option value="always">{t("appearance.always")}</option>
          </select>
        </Row>
      </SettingsCard>
    </ContentFrame>
  );
}

function WallpaperPane() {
  const t = useT();
  const sys = useSystem();

  return (
    <ContentFrame>
      <h1 className="pt-1 pb-4" style={{ color: "rgba(255,255,255,0.94)", fontSize: 30, fontWeight: 800 }}>{t("settings.wallpaper")}</h1>
      <div className="wall-current">
        <WallpaperSample id={sys.wallpaper}/>
        <strong>{t(WALLPAPER_PRESETS.find(p=>p.id===sys.wallpaper)!.labelKey)}</strong>
      </div>
      {[true,false].map(nature => <div key={String(nature)} className="wall-group">
        <SectionLabel>{nature ? (sys.lang==="zh" ? "自然航拍" : "Landscapes") :
          (sys.lang==="zh" ? "抽象流光" : "Abstract")}</SectionLabel>
        <div className="wall-grid">
          {WALLPAPER_PRESETS.filter(p=>isFlight(p.id)===nature).map(p=>
            <button key={p.id} type="button" data-wall={p.id} aria-pressed={sys.wallpaper===p.id}
              onClick={()=>sys.setWallpaper(p.id)}>
              <span className="wall-preview"><WallpaperSample id={p.id}/></span>
              <span>{t(p.labelKey)}</span>
              {sys.wallpaper===p.id && <b aria-hidden>✓</b>}
            </button>
          )}
        </div>
      </div>)}
      <SettingsCard>
        <Row label={sys.lang==="zh" ? "动态壁纸" : "Animate wallpaper"}>
          <input aria-label={sys.lang==="zh" ? "动态壁纸" : "Animate wallpaper"} type="checkbox"
            checked={sys.prefs.wallpaperMotion} onChange={e=>sys.configure({wallpaperMotion:e.target.checked})}/>
        </Row>
        <Row label={sys.lang==="zh" ? "深色模式下调暗壁纸" : "Dim wallpaper in Dark Mode"}>
          <input aria-label={sys.lang==="zh" ? "深色模式下调暗壁纸" : "Dim wallpaper in Dark Mode"} type="checkbox"
            checked={sys.prefs.wallpaperTint} onChange={e=>sys.configure({wallpaperTint:e.target.checked})}/>
        </Row>
      </SettingsCard>
      <p className="mt-5" style={{ ...dim, fontSize: 14 }}>{t("wallpaper.note")}</p>
    </ContentFrame>
  );
}

function supported(pane: Pane) {
  return !["wifi","bluetooth","vpn","siri","battery"].includes(pane.id);
}

function WebPane({pane}:{pane:Pane}) {
  const {lang,prefs,configure}=useSystem();
  const zh=lang==="zh";
  const t=useT();
  const [info,setInfo]=useState("");
  useEffect(()=>{
    function update(){
      if(pane.id==="network") setInfo(navigator.onLine ? (zh?"已联网":"Online") : (zh?"离线":"Offline"));
      if(pane.id==="displays") setInfo([window.innerWidth,window.innerHeight].join(" × ")+" · "+window.devicePixelRatio+"×");
      if(pane.id==="screenTime") setInfo(Math.floor(performance.now()/60000)+(zh?" 分钟":" min"));
    }
    setInfo(""); update();
    const timer=pane.id==="screenTime"?window.setInterval(update,10000):undefined;
    window.addEventListener("online",update);window.addEventListener("offline",update);window.addEventListener("resize",update);
    return ()=>{clearInterval(timer);window.removeEventListener("online",update);window.removeEventListener("offline",update);window.removeEventListener("resize",update);};
  },[pane.id,zh]);
  function toggle(key:keyof typeof prefs,label:string){
    return <Row label={label}><input type="checkbox" aria-label={label} checked={prefs[key]} onChange={e=>configure({[key]:e.target.checked})}/></Row>;
  }
  return <ContentFrame>
    <h1 className="mb-6 text-2xl font-bold">{t(pane.labelKey)}</h1>
    <SettingsCard>
      {info && <Row label={pane.id==="screenTime"?(zh?"本页打开时间":"Time since page load"):t(pane.labelKey)}>{info}</Row>}
      {pane.id==="notif" && <Row label={zh?"通知中心":"Notifications"}><button onClick={()=>window.dispatchEvent(new Event("os:notifications"))}>{zh?"打开":"Open"} ↗</button></Row>}
      {pane.id==="desktop" && <>{toggle("widgets",zh?"桌面小组件":"Desktop widgets")}{toggle("magnify",zh?"程序坞放大":"Dock magnification")}</>}
      {pane.id==="accessibility" && <>{toggle("reduceMotion",zh?"减少动态效果":"Reduce motion")}{toggle("highContrast",zh?"增强对比度":"Increase contrast")}</>}
      {pane.id==="displays" && toggle("dim",zh?"调暗墙纸":"Dim wallpaper")}
      {pane.id==="menubar" && <>{toggle("seconds",zh?"显示秒数":"Show seconds")}{toggle("clock24",zh?"24 小时制":"24-hour clock")}</>}
      {pane.id==="spotlight" && toggle("spotlightKeys","Spotlight · ⌘ Space")}
      {pane.id==="lockScreen" && toggle("lockOnHide",zh?"离开标签页时显示锁屏（仅视觉效果）":"Show lock screen when tab is hidden (visual only)")}
      {pane.id==="focus" && toggle("focus",zh?"隐藏小组件并淡化程序坞":"Hide widgets and dim Dock")}
      {pane.id==="sound" && <Row label={zh?"测试声音":"Test sound"}><button onClick={async()=>{
        const audio=new AudioContext();
        try {
          await audio.resume();
          const tone=audio.createOscillator(),gain=audio.createGain();
          gain.gain.value=.04;gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.35);
          tone.connect(gain).connect(audio.destination);tone.onended=()=>void audio.close();tone.start();tone.stop(audio.currentTime+.4);
        } catch {void audio.close();}
      }}>▶</button></Row>}
    </SettingsCard>
  </ContentFrame>;
}

export default function Settings({ windowId }: AppComponentProps) {
  const t = useT();
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const initial = useWindowManager().state.windows.get(windowId)?.meta?.pane;
  const [history, setHistory] = useState<PaneId[]>([initial==="wallpaper"?"wallpaper":"general"]);
  useEffect(()=>{
    function open(e:Event){if ((e as CustomEvent).detail===windowId) navigate("wallpaper");}
    window.addEventListener("openWallpaper",open);
    return ()=>window.removeEventListener("openWallpaper",open);
  });
  const [index, setIndex] = useState(0);
  const [sidebar, setSidebar] = useState(true);
  const sel = history[index];
  function navigate(id: PaneId) {
    if (search.current?.closest("[data-phone]")) setSidebar(false);
    if (sel === id) return;
    setHistory([...history.slice(0, index + 1), id]);
    setIndex(index + 1);
  }
  const toggle = () => setSidebar(v => !v);
  useAppMenuListener("settings", ({ type }) => {
    if (type === "toggle-sidebar") toggle();
    if (type === "find") {
      setSidebar(true);
      requestAnimationFrame(() => { search.current?.focus(); search.current?.select(); });
    }
    if (type === "back" && index > 0) setIndex(index - 1);
    if (type === "forward" && index + 1 < history.length) setIndex(index + 1);
    if (type === "show-general") navigate("general");
    if (type === "show-appearance") navigate("appearance");
    if (type === "show-wallpaper") navigate("wallpaper");
  }, windowId);

  const panes: Pane[] = [
    { id: "wifi", labelKey: "settings.wifi", color: "#0a84ff", glyph: glyphs.wifi },
    { id: "bluetooth", labelKey: "settings.bluetooth", color: "#0a84ff", glyph: glyphs.bluetooth },
    { id: "network", labelKey: "settings.network", color: "#0a84ff", glyph: glyphs.network },
    { id: "vpn", labelKey: "settings.vpn", color: "#0a84ff", glyph: glyphs.vpn },
    { id: "battery", labelKey: "settings.battery", color: "#34c759", glyph: glyphs.battery, groupAfter: true },
    { id: "general", labelKey: "settings.general", color: "linear-gradient(#bfc1c9,#8c8f98)", glyph: glyphs.general },
    { id: "accessibility", labelKey: "settings.accessibility", color: "#0a84ff", glyph: glyphs.accessibility },
    { id: "appearance", labelKey: "settings.appearance", color: "linear-gradient(135deg,#111,#f7f7f7)", glyph: glyphs.appearance },
    { id: "siri", labelKey: "settings.siri", color: "conic-gradient(from 20deg,#ff375f,#af52de,#64d2ff,#30d158,#ff9f0a,#ff375f)", glyph: glyphs.siri },
    { id: "desktop", labelKey: "settings.desktop", color: "#111", glyph: glyphs.desktop },
    { id: "displays", labelKey: "settings.displays", color: "#0a84ff", glyph: glyphs.displays },
    { id: "menubar", labelKey: "settings.menuBar", color: "linear-gradient(#c4c5ca,#90939b)", glyph: glyphs.menubar },
    { id: "spotlight", labelKey: "settings.spotlight", color: "#0a84ff", glyph: glyphs.spotlight },
    { id: "wallpaper", labelKey: "settings.wallpaper", color: "#32d3e6", glyph: glyphs.wallpaper, groupAfter: true },
    { id: "notif", labelKey: "settings.notif", color: "#ff453a", glyph: glyphs.notif },
    { id: "sound", labelKey: "settings.sound", color: "#ff2d55", glyph: glyphs.sound },
    { id: "focus", labelKey: "settings.focus", color: "#5e5ce6", glyph: glyphs.focus },
    { id: "screenTime", labelKey: "settings.screenTime", color: "#5e5ce6", glyph: glyphs.screenTime, groupAfter: true },
    { id: "lockScreen", labelKey: "settings.lockScreen", color: "#111", glyph: glyphs.lockScreen },
  ];

  const terms: Partial<Record<PaneId, string>> = {
    appearance: "外观 强调色 颜色 主题 深色 浅色 自动 边栏 sidebar accent color theme light dark auto",
    general: "通用 语言 地区 中文 英文 language region english",
    wallpaper:  "晨雾 Morning Mist 墙纸 壁纸 背景 background " + WALLPAPER_PRESETS.map(p => t(p.labelKey)).join(" "),
  };
  const matches = panes.filter(p => [p.id, t(p.labelKey), terms[p.id]].join(" ").toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div data-can-back={index > 0} data-can-forward={index + 1 < history.length} className="flex h-full overflow-hidden text-white/90" style={{ backgroundColor: "rgba(29,32,42,.84)", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
      {sidebar && <aside className="flex-shrink-0 overflow-y-auto pt-4 pb-5" style={{ width: 252, backgroundColor: "rgba(10,18,34,.45)", borderRight: "1px solid rgba(255,255,255,0.11)" }}>
        <div className="px-5 pb-4">
          <div className="h-10 flex items-center gap-3 px-4 rounded-full" style={{ backgroundColor: "rgba(255,255,255,0.08)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7.5" /><path d="M20 20l-3.8-3.8" /></svg>
            <input ref={search} type="search" aria-label={t("settings.search")} placeholder={t("settings.search")}
              className="min-w-0 w-full text-[14px] text-white placeholder:text-white/65"
              value={query} onChange={e => setQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Escape") setQuery("");
                const first = matches.find(supported);
                if (e.key === "Enter" && first) navigate(first.id);
              }} />
          </div>
        </div>

        <div className="flex items-center gap-3 px-5 pb-5">
          <div className="flex items-center justify-center flex-shrink-0" style={{ width: 52, height: 52, borderRadius: "50%", background: "linear-gradient(145deg,#82d9ff,#4552c8)", color: "white", fontSize: 20, fontWeight: 700 }}>
            K4
          </div>
          <div className="min-w-0">
            <div className="truncate" style={{ color: "rgba(255,255,255,0.94)", fontSize: 17, fontWeight: 800 }}>{t("settings.accountName")}</div>
            <div style={{ ...dim, fontSize: 14, fontWeight: 600 }}>{t("settings.appleAccount")}</div>
          </div>
        </div>

        <div className="px-3">
          {!matches.length && <p className="px-3 text-sm text-white/70">{t("settings.noMatches")}</p>}
          {matches.map(p => {
            const active = sel === p.id;
            return (
              <div key={p.id}>
                <button
                  type="button"
                  disabled={!supported(p)} onClick={() => navigate(p.id)} aria-pressed={active} title={supported(p)?t(p.labelKey):t("menu.unsupported")}
                  className="disabled:opacity-40 w-full flex items-center gap-3 rounded-[12px] px-3 text-left"
                  style={{
                    height: 42,
                    color: active ? "white" : "rgba(255,255,255,0.84)",
                    background: active ? "linear-gradient(#0a84ff,#0067df)" : "transparent",
                    fontSize: 17,
                    fontWeight: 700,
                  }}
                >
                  <IconTile color={p.color}>{p.glyph}</IconTile>
                  <span className="truncate">{t(p.labelKey)}</span>
                </button>
                {!query && p.groupAfter && <div style={{ height: 18 }} />}
              </div>
            );
          })}
        </div>
      </aside>}

      <main className="flex-1 min-w-0 flex flex-col">
        <Toolbar toggle={toggle} back={index ? () => setIndex(index - 1) : undefined}
          forward={index + 1 < history.length ? () => setIndex(index + 1) : undefined} />
        {sel === "general" ? (
          <GeneralPane />
        ) : sel === "appearance" ? (
          <AppearancePane />
        ) : sel === "wallpaper" ? (
          <WallpaperPane />
        ) : <WebPane pane={panes.find(p=>p.id===sel)!}/>}
      </main>
    </div>
  );
}
