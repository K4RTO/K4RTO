"use client";

import { useState, useEffect } from "react";
import type { AppComponentProps } from "@/apps/registry";
import { useT, useSystem } from "@/contexts/SystemContext";

import { useAppMenuListener } from "@/lib/menubar/appMenu";

interface CityConfig {
  key: string;
  tz: string;
  labelKey: string;
  subtitleKey: string;
}

const CITIES: CityConfig[] = [
  { key: "shenzhen",   tz: "Asia/Shanghai",       labelKey: "clock.shenzhen",   subtitleKey: "clock.sub.shenzhen" },
  { key: "beijing",    tz: "Asia/Shanghai",        labelKey: "clock.beijing",    subtitleKey: "clock.sub.beijing" },
  { key: "canberra",   tz: "Australia/Sydney",     labelKey: "clock.canberra",   subtitleKey: "clock.sub.canberra" },
  { key: "losangeles", tz: "America/Los_Angeles",  labelKey: "clock.losAngeles", subtitleKey: "clock.sub.losAngeles" },
  { key: "newyork",    tz: "America/New_York",     labelKey: "clock.newYork",    subtitleKey: "clock.sub.newYork" },
  { key: "london",     tz: "Europe/London",        labelKey: "clock.london",     subtitleKey: "clock.sub.london" },
  { key: "paris",      tz: "Europe/Paris",         labelKey: "clock.paris",      subtitleKey: "clock.sub.paris" },
];

function getTimeInTz(tz: string, locale: string) {
  const now = new Date();
  // Hand parts always parsed from a fixed numeric format ("en-US" 24h) so
  // the hour/minute/second math is locale-independent. Only the display
  // strings below use the user's locale.
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hour: "numeric", minute: "2-digit", second: "2-digit", hour12: false,
  }).formatToParts(now);
  const h = parseInt(parts.find(p => p.type === "hour")?.value ?? "0");
  const m = parseInt(parts.find(p => p.type === "minute")?.value ?? "0");
  const s = parseInt(parts.find(p => p.type === "second")?.value ?? "0");

  // 12h vs 24h follows the locale (zh-CN → 24h, en-US → 12h with AM/PM)
  // which matches what a user from each region naturally expects.
  const timeStr = new Intl.DateTimeFormat(locale, {
    timeZone: tz, hour: "numeric", minute: "2-digit",
  }).format(now);

  const dateStr = new Intl.DateTimeFormat(locale, {
    timeZone: tz, weekday: "short", month: "short", day: "numeric",
  }).format(now);

  const calendarDay = (timeZone?: string) => {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(now);
    const part = (type: string) => Number(parts.find(p => p.type === type)?.value);
    return Date.UTC(part("year"), part("month") - 1, part("day"));
  };
  const diff = (calendarDay(tz) - calendarDay()) / 86400000;

  return { h, m, s, timeStr, dateStr, diff };
}

const HOUR_TICKS = Array.from({ length: 12 }, (_, i) => {
  const a = (i * 30 - 90) * Math.PI / 180;
  const isMaj = i % 3 === 0;
  const r1 = 40, r2 = isMaj ? 34 : 37;
  return { x1: 50 + r1 * Math.cos(a), y1: 50 + r1 * Math.sin(a), x2: 50 + r2 * Math.cos(a), y2: 50 + r2 * Math.sin(a), isMaj };
});

function AnalogClock({ h, m, s, id }: { h: number; m: number; s: number; id: string }) {
  const hAngle = ((h % 12) * 30 + m * 0.5) - 90;
  const mAngle = m * 6 - 90;
  const sAngle = s * 6 - 90;
  const toXY = (angle: number, r: number) => ({
    x: 50 + r * Math.cos(angle * Math.PI / 180),
    y: 50 + r * Math.sin(angle * Math.PI / 180),
  });
  const hEnd = toXY(hAngle, 26);
  const mEnd = toXY(mAngle, 34);
  const sEnd = toXY(sAngle, 36);
  const sTail = toXY(sAngle + 180, 10);
  const gradId = `cg-${id}`;

  return (
    <svg viewBox="0 0 100 100" width="96" height="96">
      <defs>
        <radialGradient id={gradId} cx="40%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#3a3a3c" />
          <stop offset="100%" stopColor="#1a1a1c" />
        </radialGradient>
      </defs>
      {/* Bezel */}
      <circle cx="50" cy="50" r="48" fill="rgba(255,255,255,0.12)" />
      {/* Face */}
      <circle cx="50" cy="50" r="44" fill={`url(#${gradId})`} />
      {/* Hour ticks */}
      {HOUR_TICKS.map((t, i) => (
        <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2}
          stroke="white" strokeOpacity={t.isMaj ? 0.85 : 0.35}
          strokeWidth={t.isMaj ? 2.5 : 1.5} strokeLinecap="round" />
      ))}
      {/* Hour hand */}
      <line x1="50" y1="50" x2={hEnd.x} y2={hEnd.y}
        stroke="white" strokeWidth="4.5" strokeLinecap="round" strokeOpacity="0.95" />
      {/* Minute hand */}
      <line x1="50" y1="50" x2={mEnd.x} y2={mEnd.y}
        stroke="white" strokeWidth="3" strokeLinecap="round" strokeOpacity="0.9" />
      {/* Second hand */}
      <line x1={sTail.x} y1={sTail.y} x2={sEnd.x} y2={sEnd.y}
        stroke="#FF3B30" strokeWidth="1.5" strokeLinecap="round" />
      {/* Center */}
      <circle cx="50" cy="50" r="4" fill="#2c2c2e" stroke="rgba(255,255,255,0.3)" strokeWidth="1" />
      <circle cx="50" cy="50" r="2" fill="#FF3B30" />
      {/* Gloss */}
      <ellipse cx="38" cy="34" rx="14" ry="9" fill="white" opacity="0.06" />
    </svg>
  );
}

function formatDuration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, "0")).join(":");
}

function nextAlarm(time: string, stamp: number) {
  const [hour, minute] = time.split(":").map(Number);
  const date = new Date(stamp);
  date.setHours(hour, minute, 0, 0);
  if (date.getTime() <= stamp) date.setDate(date.getDate() + 1);
  return date.getTime();
}

export default function Clock({ windowId }: AppComponentProps) {
  const t = useT();
  const { lang } = useSystem();
  const locale = lang === "zh" ? "zh-CN" : "en-US";
  const zh = lang === "zh";
  const [view, setView] = useState("world");
  const [now, setNow] = useState(Date.now);
  const [alarmTime, setAlarmTime] = useState("07:00");
  const [alarms, setAlarms] = useState<number[]>([]);
  const alarm = alarms[0];
  const ringing = alarm !== undefined && now >= alarm;
  const [started, setStarted] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [laps, setLaps] = useState<number[]>([]);
  const [seconds, setSeconds] = useState("300");
  const [deadline, setDeadline] = useState<number | null>(null);
  const [paused, setPaused] = useState<number | null>(null);
  const duration = Number(seconds) * 1000;
  const remaining = deadline === null ? paused ?? duration : Math.max(0, deadline - now);
  const finished = deadline !== null && remaining === 0;
  const countdown = deadline !== null && !finished ? formatDuration(Math.ceil(remaining/1000)*1000).split(".")[0] : "";
  useEffect(()=>{
    if(deadline!==null) window.dispatchEvent(new CustomEvent("os:timer",{detail:countdown}));
  },[countdown,deadline]);
  useEffect(()=>{
    if(deadline!==null) return ()=>{window.dispatchEvent(new CustomEvent("os:timer",{detail:""}))};
  },[deadline]);
  useEffect(()=>{
    if (ringing) window.dispatchEvent(new CustomEvent("os:notice",{detail:t("menu.clock.alarm")+" · "+new Date(alarm).toLocaleTimeString(locale)}));
  },[ringing,alarm]);
  useEffect(()=>{
    if (finished) window.dispatchEvent(new CustomEvent("os:notice",{detail:zh?"计时结束":"Time’s up"}));
  },[finished]);
  const watch = elapsed + (started === null ? 0 : Math.max(0, now - started));
  const fast = view === "stopwatch" && started !== null;
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), fast ? 50 : view === "world" ? 1000 : 250);
    return () => clearInterval(id);
  }, [fast, view]);
  useAppMenuListener("clock", ({ type }) => {
    if (type === "view-alarm") setView("alarm");
    if (type === "view-world") setView("world");
    if (type === "view-stopwatch") setView("stopwatch");
    if (type === "view-timer") setView("timer");
  }, windowId);

  const reset = zh ? "重置" : "Reset";
  const start = zh ? "开始" : "Start";
  const pause = zh ? "暂停" : "Pause";
  const control = "rounded-full bg-white/10 px-5 py-2 hover:bg-white/20 disabled:opacity-35";

  return (
    <div
      className="h-full overflow-auto"
      style={{
        background: "linear-gradient(150deg, #0a1830de, #0d0e1cf7)",
        color: "white",
        fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif",
        animation: "fadeIn 0.2s ease",
      }}
    >
      {/* Keep alerts in view even when the city list is scrolled. */}
      <header className="sticky top-0 z-10">
        <div
          className="glass-surface glass-thin px-6 py-3 flex items-center"
          style={{ borderRadius: 0, boxShadow: "inset 0 -1px 0 rgba(255,255,255,0.08)", zIndex: 10 }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" className="mr-2 opacity-70">
            <circle cx="12" cy="12" r="10" stroke="white" strokeWidth="1.5" />
            <path d="M12 6v6l4 2" stroke="white" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          {["world", "alarm", "stopwatch", "timer"].map(id => (
            <button key={id} aria-pressed={view === id} className="rounded-lg px-3 py-1 text-sm aria-pressed:bg-white/20" onClick={() => setView(id)}>
              {t(id === "world" ? "clock.worldClock" : "menu.clock." + id)}
            </button>
          ))}
        </div>
        {ringing && <div role="alert" className="flex items-center justify-center gap-4 bg-orange-400 py-2 text-black">
          {t("menu.clock.alarm")} · {new Date(alarm).toLocaleTimeString(locale)}
          <button className="rounded-full bg-black/10 px-3" onClick={() => setAlarms(list=>list.slice(1))}>{zh ? "关闭" : "Dismiss"}</button>
        </div>}
        {finished && <button aria-live="assertive" className="w-full bg-orange-400 py-2 text-black" onClick={() => setDeadline(null)}>
          {zh ? "计时结束 · 关闭" : "Time’s up · Dismiss"}
        </button>}
      </header>
      {view === "alarm" && (
        <div className="flex flex-col items-center gap-5 py-8">
          <input type="time" className="rounded-xl bg-white/10 p-3 text-4xl tabular-nums [color-scheme:dark]"
            aria-label={t("menu.clock.alarm")} value={alarmTime} onChange={e => setAlarmTime(e.target.value)} />
          <button className={control} disabled={!alarmTime} onClick={()=>{
            const stamp=nextAlarm(alarmTime,Date.now());
            setAlarms(list=>Array.from(new Set([...list,stamp])).sort((a,b)=>a-b));
          }}>{zh ? "设置闹钟" : "Set alarm"}</button>
          {alarms.map(stamp=><div key={stamp}>
            {new Date(stamp).toLocaleString(locale, {dateStyle:"medium",timeStyle:"short"})}
            <button className="ml-4 text-orange-300" onClick={()=>setAlarms(list=>list.filter(v=>v!==stamp))}>{zh?"取消闹钟":"Cancel alarm"}</button>
          </div>)}
          <small className="text-white/60">{zh ? "一次性闹钟 · 仅在时钟打开时显示视觉提醒" : "One-time visual alert while Clock is open"}</small>
        </div>
      )}
      {view === "timer" && (
        <div className="flex flex-col items-center gap-5 py-8">
          <div className="flex gap-3">
            {[25,5,15].map(min=><button key={min} className={control} disabled={deadline!==null||paused!==null}
              onClick={()=>setSeconds(String(min*60))}>{min===25?(zh?"番茄专注":"Pomodoro"):(zh?"休息":"Break")} · {min}m</button>)}
          </div>
          <label>{zh ? "秒" : "Seconds"} <input className="w-24 rounded-md bg-white/10 p-1" type="number" min="1" max="86400" value={seconds}
            disabled={deadline !== null || paused !== null} onChange={e => setSeconds(e.target.value)} /></label>
          <output className="text-6xl font-light tabular-nums text-orange-300">{duration >= 1000 && duration <= 86400000 && Number.isInteger(Number(seconds)) ? formatDuration(Math.ceil(remaining / 1000) * 1000) : "—"}</output>
          <div className="flex gap-4">
            <button className={control} onClick={() => { setDeadline(null); setPaused(null); }}>{reset}</button>
            <button className={control} disabled={finished || !Number.isInteger(Number(seconds)) || duration < 1000 || duration > 86400000}
              onClick={() => {
                const stamp = Date.now();
                setNow(stamp);
                if (deadline === null) { setDeadline(stamp + remaining); setPaused(null); }
                else if (deadline > stamp) { setPaused(deadline - stamp); setDeadline(null); }
              }}>{deadline === null ? start : pause}</button>
          </div>
          <small className="text-white/60">{zh ? "保持时钟打开，结束时显示提示" : "Keep Clock open for an on-screen alert"}</small>
        </div>
      )}
      {view === "stopwatch" && (
        <div className="flex flex-col items-center gap-5 py-8">
          <div className="text-6xl font-light tabular-nums">{formatDuration(watch)}.{String(Math.floor(watch / 10) % 100).padStart(2, "0")}</div>
          <div className="flex gap-4">
            <button className={control} onClick={() => {
              if (started === null) { setElapsed(0); setLaps([]); }
              else setLaps(prev => [elapsed + Date.now() - started, ...prev]);
            }}>{started === null ? reset : zh ? "计次" : "Lap"}</button>
            <button className={control} onClick={() => {
              const stamp = Date.now();
              setNow(stamp);
              if (started !== null) setElapsed(elapsed + stamp - started);
              setStarted(started === null ? stamp : null);
            }}>{started === null ? start : pause}</button>
          </div>
          {laps.map((ms, i) => <div key={laps.length - i} className="flex w-64 justify-between border-b border-white/10 tabular-nums">
            <span>#{laps.length - i}</span><span>{((ms - (laps[i + 1] ?? 0)) / 1000).toFixed(2)} s</span>
          </div>)}
        </div>
      )}
      {view === "world" && (
      <div
        className="clock-cities grid p-4 gap-3"
        style={{ gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))" }}
      >
        <svg role="img" aria-label={zh?"世界时区示意图":"World time zones"} viewBox="0 0 360 155" className="col-span-full h-40 w-full rounded-xl bg-slate-900">
          <path fill="#334961" d="M12 34L63 15 108 30 121 45 90 54 83 68 98 81 72 66 58 51 30 40ZM98 80L125 82 146 98 114 145 110 117 98 102ZM125 10L165 14 144 31ZM162 59L190 51 217 65 231 87 215 114 200 125 186 91 164 88ZM169 48L195 22 211 32 244 15 345 22 304 58 294 83 276 68 257 85 246 64 228 74 203 49ZM293 105L323 99 334 122 302 132 292 119Z"/>
          {CITIES.map((city,i)=>{
            const [x,y]=[[294,67],[296,50],[329,125],[62,56],[106,49],[180,38],[182,42]][i];
            const clock=getTimeInTz(city.tz,locale);
            return <circle key={city.key} cx={x} cy={y} r="2.5" fill={clock.h<6||clock.h>=20?"#8ebdff":"#ffc24a"}>
              <title>{t(city.labelKey)} · {clock.timeStr}</title>
            </circle>
          })}
        </svg>
        {CITIES.map((city) => {
          const { h, m, s, timeStr, dateStr, diff } = getTimeInTz(city.tz, locale);
          const isNight = h < 6 || h >= 20;

          return (
            <div
              key={city.key}
              className="flex flex-col items-center rounded-2xl overflow-hidden"
              style={{
                background: isNight ? "linear-gradient(145deg,#35437488,#111c37)" : "linear-gradient(145deg,#1f5987aa,#173756)",
                border: "1px solid rgba(255,255,255,0.09)",
                padding: "14px 16px",
                transition: "background-color 0.3s",
              }}
            >
              {/* Analog clock */}
              <AnalogClock h={h} m={m} s={s} id={city.key} />

              {/* City name */}
              <div style={{ fontSize: 17, fontWeight: 600, color: "rgba(255,255,255,0.95)", marginTop: 12 }}>
                {t(city.labelKey)}
              </div>

              {/* Date */}
              <div style={{ fontSize: 12, color: "rgba(255,255,255,0.7)", marginTop: 2 }}>
                {dateStr}
                {diff !== 0 && (
                  <span style={{ color: "#FF9F0A", marginLeft: 4 }}>
                    {diff > 0 ? "+" + diff : diff}
                  </span>
                )}
              </div>

              {/* Digital time */}
              <div style={{ fontVariantNumeric: "tabular-nums", fontSize: 22, fontWeight: 500, color: isNight ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.9)", marginTop: 8, letterSpacing: "0.02em" }}>
                {timeStr}
              </div>
            </div>
          );
        })}
      </div>)}
    </div>
  );
}
