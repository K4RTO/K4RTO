"use client";

import { ToolIcon } from "@/components/shared/AppIcon";

import { useState, useEffect, useMemo, useRef } from "react";
import type { AppComponentProps } from "@/apps/registry";
import { useT, useSystem } from "@/contexts/SystemContext";
import { useAppMenuListener } from "@/lib/menubar/appMenu";

/** Event model — keep it simple. ISO date (YYYY-MM-DD) keys avoid any
 *  timezone math during render; time is optional ("HH:mm") for all-day vs
 *  timed entries. id is a non-secret nonce so React can key reliably. */
interface CalEvent {
  id: string;
  date: string;   // "YYYY-MM-DD"
  title: string;
  time?: string;  // "HH:mm" or undefined for all-day
  repeat?: string;
  remind?: boolean;
}

const LS_EVENTS = "k4rto.calendar.events";

function pad2(n: number): string { return n < 10 ? `0${n}` : `${n}`; }
function dateKey(y: number, m: number, d: number): string { return `${y}-${pad2(m + 1)}-${pad2(d)}`; }
function loadEvents(): CalEvent[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(LS_EVENTS);
    if (!raw) return [];
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.filter((e): e is CalEvent =>
      e && typeof e.id === "string" && typeof e.date === "string" && typeof e.title === "string" && (e.time == null || typeof e.time === "string")
    );
  } catch { return []; }
}

function occurs(event: CalEvent, day: string) {
  if (day === event.date) return true;
  if (day < event.date) return false;
  return event.repeat === "daily" ||
    (event.repeat === "weekly" && (Date.parse(day)-Date.parse(event.date)) % 604800000 === 0) ||
    (event.repeat === "monthly" && day.slice(-2) === event.date.slice(-2));
}
function daysInMonth(y: number, m: number) { return new Date(y, m + 1, 0).getDate(); }
function firstDay(y: number, m: number) { return new Date(y, m, 1).getDay(); }

interface Cell { day: number; month: number; year: number; current: boolean; }

function buildGrid(y: number, m: number): Cell[] {
  const first = firstDay(y, m);
  const days = daysInMonth(y, m);
  const pm = m === 0 ? 11 : m - 1;
  const py = m === 0 ? y - 1 : y;
  const nm = m === 11 ? 0 : m + 1;
  const ny = m === 11 ? y + 1 : y;
  const pdim = daysInMonth(py, pm);
  const cells: Cell[] = [];
  for (let i = first - 1; i >= 0; i--) cells.push({ day: pdim - i, month: pm, year: py, current: false });
  for (let d = 1; d <= days; d++) cells.push({ day: d, month: m, year: y, current: true });
  let nd = 1;
  while (cells.length < 42) cells.push({ day: nd++, month: nm, year: ny, current: false });
  return cells;
}

function weekDates(day: Cell): Cell[] {
  const offset = new Date(day.year, day.month, day.day).getDay();
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(day.year, day.month, day.day - offset + i);
    return { year: date.getFullYear(), month: date.getMonth(), day: date.getDate(), current: true };
  });
}

export default function Calendar({ windowId }: AppComponentProps) {
  const t = useT();
  const { lang } = useSystem();
  // Status bar date string follows the UI lang so a zh user sees a Chinese-
  // formatted date instead of "Thursday, June 4". Date itself is in the
  // user's system timezone — JS Date is always local-tz by default.
  const dateLocale = lang === "zh" ? "zh-CN" : "en-US";
  const today = new Date();
  const td = today.getDate(), tm = today.getMonth(), ty = today.getFullYear();

  const [view, setView] = useState("month");
  const [vm, setVm] = useState(tm);
  const [vy, setVy] = useState(ty);
  const [sel, setSel] = useState<Cell | null>(null);

  const [mm, setMm] = useState(tm);
  const [my, setMy] = useState(ty);

  // Events — loaded once on mount, persisted to localStorage on every change.
  const [events, setEvents] = useState<CalEvent[]>(() => loadEvents());
  useEffect(() => {
    try { localStorage.setItem(LS_EVENTS, JSON.stringify(events)); } catch { /* ignore */ }
  }, [events]);

  const notified = useRef(new Set<string>());
  useEffect(()=>{
    function check() {
      const now = new Date();
      const day = dateKey(now.getFullYear(),now.getMonth(),now.getDate());
      for(const event of events) {
        const key = event.id + day;
        if(event.remind && occurs(event,day) && event.time === now.toTimeString().slice(0,5) && !notified.current.has(key)){
          notified.current.add(key);
          window.dispatchEvent(new CustomEvent("os:notice",{detail:event.time+" · "+event.title}));
        }
      }
    }
    check();
    const timer = setInterval(check,15000);
    return ()=>clearInterval(timer);
  },[events]);
  const holidays: Record<string,string> = lang==="zh" ? {"01-01":"元旦","05-01":"劳动节","10-01":"国庆节","12-25":"圣诞节"} :
    {"01-01":"New Year’s Day","05-01":"Labour Day","10-01":"China National Day","12-25":"Christmas"};
  const eventsByDay = useMemo(() => {
    const m = new Map<string, CalEvent[]>();
    for(let month=-1;month<=12;month++){
      const start=new Date(vy,month,1);
      const year=start.getFullYear(), idx=start.getMonth();
      for(let d=1;d<=daysInMonth(year,idx);d++){
        const key=dateKey(year,idx,d);
        const matches=events.filter(e=>occurs(e,key));
        if(matches.length) m.set(key,matches);
      }
    }
    // Sort each day's events: timed entries first (chronologically), then all-day.
    for (const arr of m.values()) {
      arr.sort((a, b) => {
        if (a.time && b.time) return a.time.localeCompare(b.time);
        if (a.time) return -1;
        if (b.time) return 1;
        return a.title.localeCompare(b.title);
      });
    }
    return m;
  }, [events,vy]);

  // New-event form state — only relevant when sel is set.
  const [newTitle, setNewTitle] = useState("");
  const [newTime, setNewTime] = useState("");
  const [repeat,setRepeat]=useState("");
  const [remind,setRemind]=useState(false);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const validTime = !newTime || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(newTime);
  function addEvent() {
    if (!sel || !newTitle.trim() || !validTime) return;
    const ev: CalEvent = {
      id: `${Date.now()}-${Math.floor(Math.random() * 1e6).toString(36)}`,
      date: dateKey(sel.year, sel.month, sel.day),
      title: newTitle.trim(),
      time: newTime || undefined,
      repeat, remind: !!newTime && remind,
    };
    setEvents(prev => [...prev, ev]);
    setNewTitle("");
    setNewTime("");
    // Refocus so users can rapid-fire entries.
    titleInputRef.current?.focus();
  }
  function deleteEvent(id: string) {
    setEvents(prev => prev.filter(e => e.id !== id));
  }

  // Build translated arrays
  const MONTHS   = Array.from({ length: 12 }, (_, i) => t(`cal.month.${i}`));
  const MONTHS_S = Array.from({ length: 12 }, (_, i) => t(`cal.monthS.${i}`));
  const DAYS     = Array.from({ length: 7 },  (_, i) => t(`cal.day.${i}`));

  const focus = sel ?? { year: ty, month: tm, day: td, current: true };
  const agenda = eventsByDay.get(dateKey(focus.year, focus.month, focus.day)) ?? [];
  function selectDate(c: Cell) {
    setSel(c); setVm(c.month); setVy(c.year); setMm(c.month); setMy(c.year);
  }
  function moveDay(delta: number) {
    const d = new Date(focus.year, focus.month, focus.day + delta);
    selectDate({ year: d.getFullYear(), month: d.getMonth(), day: d.getDate(), current: true });
  }
  function newEvent() {
    selectDate(focus);
    requestAnimationFrame(() => {titleInputRef.current?.focus();titleInputRef.current?.scrollIntoView({block:"nearest"});});
  }
  function moveMonth(offset: number) {
    const target = new Date(vy, vm + offset, 1);
    selectDate({ year: target.getFullYear(), month: target.getMonth(), day: 1, current: true });
  }
  function move(offset: number) {
    if (view === "day" || view === "week") moveDay(offset * (view === "week" ? 7 : 1));
    else moveMonth(offset * (view === "year" ? 12 : 1));
  }
  function prevMini() { if (mm === 0) { setMm(11); setMy(my-1); } else setMm(mm-1); }
  function nextMini() { if (mm === 11) { setMm(0); setMy(my+1); } else setMm(mm+1); }
  function goToday() { setVm(tm); setVy(ty); setMm(tm); setMy(ty); setSel({ year: ty, month: tm, day: td, current: true }); }

  useAppMenuListener("calendar", (detail) => {
    if (detail.type === "go-today") goToday();
    if (detail.type === "new-event") newEvent();
    if (detail.type === "previous") move(-1);
    if (detail.type === "next") move(1);
    if (detail.type === "view-month") setView("month");
    if (detail.type === "view-week") setView("week");
    if (detail.type === "view-year") setView("year");
    if (detail.type === "view-day") { selectDate(focus); setView("day"); }
  }, windowId);

  const isToday = (c: Cell) => c.day === td && c.month === tm && c.year === ty;
  const isSel = (c: Cell) => sel ? c.day === sel.day && c.month === sel.month && c.year === sel.year : false;

  function DayDot({ c, size = 28 }: { c: Cell; size?: number }) {
    const tod = isToday(c), s = isSel(c);
    const bg = (tod && s) || tod ? "#ff3b30" : s ? "#0058d0" : "transparent";
    const col = tod || s ? "white" : c.current ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.25)";
    return (
      <div style={{ width: size, height: size, borderRadius: "50%", backgroundColor: bg, color: col, fontSize: size <= 22 ? 10 : 13, fontWeight: (tod || s) ? 700 : 400, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
        {c.day}
      </div>
    );
  }

  const week = weekDates(focus);
  const weekHeading = [week[0], week[6]].map(c => new Date(c.year, c.month, c.day)
    .toLocaleDateString(dateLocale, { day: "numeric", month: "short", year: "numeric" })).join(" – ");
  const mainGrid = buildGrid(vy, vm);
  const miniGrid = buildGrid(my, mm);

  const selStr = sel
    ? new Date(sel.year, sel.month, sel.day).toLocaleDateString(dateLocale, { weekday: "long", year: "numeric", month: "long", day: "numeric" })
    : new Date().toLocaleDateString(dateLocale, { weekday: "long", year: "numeric", month: "long", day: "numeric" });

  return (
    <div className="h-full flex flex-col overflow-hidden" style={{ backgroundColor: "rgba(24,25,35,.85)", color: "white", animation: "fadeIn 0.2s ease" }}>
      <div className="calendar-split flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <div className="flex-shrink-0 flex flex-col p-3 gap-3 overflow-y-auto" style={{ width: 190, backgroundColor: "rgba(96,91,124,.21)", borderRight: "1px solid rgba(255,255,255,0.08)" }}>
          {/* Mini header */}
          <div className="flex items-center justify-between">
            <button aria-label={t("menu.go.back")} onClick={prevMini} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.45)", cursor: "pointer", fontSize: 16, padding: "0 4px" }}><ToolIcon name="back" /></button>
            <span style={{ fontSize: 12, fontWeight: 600, color: "rgba(255,255,255,0.8)" }}>{MONTHS_S[mm]} {my}</span>
            <button aria-label={t("menu.go.forward")} onClick={nextMini} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.45)", cursor: "pointer", fontSize: 16, padding: "0 4px" }}><ToolIcon name="forward" /></button>
          </div>
          {/* Mini weekday */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)" }}>
            {DAYS.map(d => <div key={d} style={{ textAlign: "center", fontSize: 9, color: "rgba(255,255,255,0.3)", fontWeight: 600 }}>{d[0]}</div>)}
          </div>
          {/* Mini grid */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 1 }}>
            {miniGrid.map((c, i) => (
              <div key={i} onClick={() => selectDate(c)} style={{ width: 20, height: 20, borderRadius: "50%", margin: "auto", backgroundColor: isToday(c) ? "#ff3b30" : isSel(c) ? "#0058d0" : "transparent", color: c.current ? "rgba(255,255,255,0.85)" : "rgba(255,255,255,0.2)", fontSize: 10, fontWeight: (isToday(c) || isSel(c)) ? 700 : 400, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                {c.day}
              </div>
            ))}
          </div>
          {/* Today button */}
          <button onClick={goToday} style={{ backgroundColor: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", color: "rgba(255,255,255,0.8)", borderRadius: 6, padding: "4px 0", fontSize: 12, cursor: "pointer", width: "100%" }}>{t("cal.today")}</button>
          {/* Events for the selected day (or today if no selection). Shows the
              add-event form when a day is selected, and the day's existing
              events with delete-on-hover. */}
          <div style={{ borderTop: "1px solid rgba(255,255,255,0.07)", paddingTop: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: "rgba(255,255,255,0.35)", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.04em" }}>{t("cal.events")}</div>
            {(() => {
              const focusedDay = sel ?? { day: td, month: tm, year: ty, current: true };
              const key = dateKey(focusedDay.year, focusedDay.month, focusedDay.day);
              const list = eventsByDay.get(key) ?? [];
              return (
                <>
                  {list.length === 0 && (
                    <div style={{ fontSize: 12, color: "rgba(255,255,255,0.3)", marginBottom: 8 }}>
                      {sel ? t("cal.noEventsDay") : t("cal.noEventsToday")}
                    </div>
                  )}
                  {list.map(ev => (
                    <div
                      key={ev.id} draggable={!ev.repeat}
                      onDragStart={e=>e.dataTransfer.setData("application/x-calendar-event",ev.id)}
                      className="group break-all"
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 6,
                        marginBottom: 6,
                        fontSize: 12,
                        color: "rgba(255,255,255,0.85)",
                      }}
                    >
                      <span style={{ width: 6, height: 6, borderRadius: "50%", backgroundColor: "#ff453a", marginTop: 5, flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        {ev.time && <span style={{ color: "rgba(255,255,255,0.55)", fontSize: 11, marginRight: 4 }}>{ev.time}</span>}
                        <span>{ev.repeat && "↻ "}{ev.title}</span>
                      </div>
                      <button
                        onClick={() => deleteEvent(ev.id)}
                        className="opacity-60 hover:opacity-100"
                        style={{ background: "none", border: "none", color: "rgba(255,255,255,0.4)", cursor: "pointer", fontSize: 14, lineHeight: 1, padding: 0, transition: "opacity 0.12s" }}
                        title={t("cal.deleteEvent")}
                        aria-label={t("cal.deleteEvent")}
                      >×</button>
                    </div>
                  ))}
                  {sel && (
                    <div style={{ marginTop: 4, display: "flex", flexDirection: "column", gap: 4 }}>
                      <input
                        ref={titleInputRef}
                        type="text"
                        value={newTitle}
                        onChange={e => setNewTitle(e.target.value)}
                        onKeyDown={e => { if (e.key === "Enter") addEvent(); }}
                        placeholder={t("cal.eventTitle")}
                        style={{
                          backgroundColor: "rgba(255,255,255,0.06)",
                          border: "1px solid rgba(255,255,255,0.1)",
                          color: "rgba(255,255,255,0.9)",
                          borderRadius: 4,
                          padding: "4px 6px",
                          fontSize: 12,
                          outline: "none",
                        }}
                      />
                      {!validTime && <small className="text-orange-300">00:00 – 23:59</small>}
                      <select className="rounded bg-neutral-700 p-1 text-xs" aria-label={lang==="zh"?"重复":"Repeat"} value={repeat} onChange={e=>setRepeat(e.target.value)}>
                        {["","daily","weekly","monthly"].map((v,i)=><option key={v} value={v}>{(lang==="zh"?["不重复","每天","每周","每月"]:["Once","Daily","Weekly","Monthly"])[i]}</option>)}
                      </select>
                      {newTime && <label className="text-xs"><input type="checkbox" checked={remind} onChange={e=>setRemind(e.target.checked)}/> {lang==="zh"?"日历打开时提醒":"Alert while open"}</label>}
                      <div style={{ display: "flex", gap: 4 }}>
                        <input
                          type="text"
                          value={newTime}
                          onChange={e => setNewTime(e.target.value)}
                          onKeyDown={e => { if (e.key === "Enter") addEvent(); }}
                          aria-invalid={!validTime}
                          aria-label={t("cal.eventTimeHint")}
                          placeholder="09:00"
                          maxLength={5}
                          style={{
                            backgroundColor: "rgba(255,255,255,0.06)",
                            border: "1px solid rgba(255,255,255,0.1)",
                            color: "rgba(255,255,255,0.9)",
                            borderRadius: 4,
                            padding: "4px 6px",
                            fontSize: 11,
                            outline: "none",
                            width: 64,
                          }}
                          title={t("cal.eventTimeHint")}
                        />
                        <button
                          onClick={addEvent}
                          disabled={!newTitle.trim() || !validTime} className="disabled:opacity-40"
                          style={{
                            flex: 1,
                            backgroundColor: newTitle.trim() ? "#0058d0" : "rgba(255,255,255,0.06)",
                            border: "1px solid rgba(255,255,255,0.12)",
                            color: newTitle.trim() ? "white" : "rgba(255,255,255,0.4)",
                            borderRadius: 4,
                            fontSize: 11,
                            cursor: newTitle.trim() ? "pointer" : "default",
                          }}
                        >{t("cal.addEvent")}</button>
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </div>

        {/* Main area */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Header */}
          <div className="month-navigation flex items-center gap-3 px-5 py-3 flex-shrink-0" style={{ borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
            <button aria-label={t("menu.go.back")} onClick={() => move(-1)} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.5)", cursor: "pointer", fontSize: 22, padding: "0 4px" }}><ToolIcon name="back" /></button>
            <h2 style={{ fontSize: 15, fontWeight: 700 }} className="truncate">{view === "day" ? selStr : view === "week" ? weekHeading : view === "year" ? vy : MONTHS[vm] + " " + vy}</h2>
            <button aria-label={t("menu.go.forward")} onClick={() => move(1)} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.5)", cursor: "pointer", fontSize: 22, padding: "0 4px" }}><ToolIcon name="forward" /></button>
            <select className="ml-auto shrink-0 rounded-md bg-zinc-700 px-2 py-1 text-xs" value={view}
              aria-label={t("menubar.view")} onChange={e => { selectDate(focus); setView(e.target.value); }}>
              {["day", "week", "month", "year"].map(id => <option key={id} value={id}>{t("menu.calendar." + id)}</option>)}
            </select>
            <button className="shrink-0 rounded-md bg-white/10 px-2" aria-label={t("menu.calendar.newEvent")} onClick={newEvent}>+</button>
          </div>
          {view === "year" ? (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-3 overflow-auto p-4">
              {MONTHS.map((month, m) => (
                <button key={m} className="rounded-xl bg-white/5 p-2 hover:bg-white/10"
                  onClick={() => { selectDate({ year: vy, month: m, day: 1, current: true }); setView("month"); }}>
                  <span className="text-sm font-medium text-red-300">{month}</span>
                  <span className="mt-1 grid grid-cols-7 text-[10px] leading-5 tabular-nums">
                    {buildGrid(vy, m).map((c, i) => <span key={i} className={!c.current ? "" : isToday(c) ? "rounded-full bg-red-500" :
                      eventsByDay.has(dateKey(vy, m, c.day)) ? "text-blue-300 underline" : ""}>{c.current ? c.day : ""}</span>)}
                  </span>
                </button>
              ))}
            </div>
          ) : view === "week" ? (
            <div className="flex flex-col gap-1 overflow-auto p-3">
              {week.map((day, i) => {
                const key = dateKey(day.year, day.month, day.day);
                const list = eventsByDay.get(key) ?? [];
                return <button key={key} aria-pressed={isSel(day)} onClick={() => selectDate(day)}
                  className="flex flex-1 items-center gap-4 rounded-lg bg-white/5 px-3 py-2 text-left text-xs hover:bg-white/10 aria-pressed:bg-blue-500/25">
                  <span className={isToday(day) ? "w-20 shrink-0 text-red-300" : "w-20 shrink-0"}>{DAYS[i]} · {day.month + 1}/{day.day}</span>
                  <span className="min-w-0">
                    {!list.length && <span className="opacity-50">{t("cal.noEventsDay")}</span>}
                    {list.map(event => <span key={event.id} className="block break-all">
                      <span className="mr-2 text-blue-300">{event.time || (lang === "zh" ? "全天" : "All day")}</span>{event.title}
                    </span>)}
                  </span>
                </button>;
              })}
            </div>
          ) : view === "day" ? <div className="overflow-auto p-4">
            {agenda.length === 0 && <p className="text-sm text-white/60">{t("cal.noEventsDay")}</p>}
            {agenda.map(event => <div key={event.id} className="mb-2 flex gap-4 rounded-lg border-l-4 border-red-400 bg-white/5 p-3 text-sm">
              <span className="shrink-0 tabular-nums text-white/70">{event.time || (lang === "zh" ? "全天" : "All day")}</span>
              <span className="break-all">{event.title}</span>
            </div>)}
          </div> : <>
          {/* Weekday headers */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", padding: "6px 16px 0" }}>
            {DAYS.map(d => <div key={d} style={{ textAlign: "center", fontSize: 11, fontWeight: 600, color: "rgba(255,255,255,0.35)", paddingBottom: 4 }}>{d}</div>)}
          </div>
          {/* Day grid — each cell shows the date in the top-right and up to 3
              event dots below, with a "+N" badge if there are more. */}
          <div style={{ flex: 1, display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gridTemplateRows: "repeat(6, 1fr)", padding: "0 16px 8px", gap: 2, overflow: "hidden" }}>
            {mainGrid.map((c, i) => {
              const k = dateKey(c.year, c.month, c.day);
              const dayEvents = eventsByDay.get(k) ?? [];
              return (
                <button key={i} aria-label={k} onDragOver={e=>e.preventDefault()} onDrop={e=>{
                  e.preventDefault();
                  const id=e.dataTransfer.getData("application/x-calendar-event");
                  setEvents(list=>list.map(ev=>ev.id===id&&!ev.repeat?{...ev,date:k}:ev));
                }} aria-pressed={isSel(c)} onClick={() => selectDate(c)} style={{ display: "flex", flexDirection: "column", alignItems: "stretch", padding: 4, borderRadius: 9, background: isSel(c) ? "#357ff52b" : c.current ? "#ffffff09" : "transparent", minHeight: 0, overflow: "hidden" }}>
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <DayDot c={c} size={30} />
                  </div>
                  {holidays[k.slice(-5)] && <small className="truncate text-[10px] text-orange-300">{holidays[k.slice(-5)]}</small>}
                  {/* Event dots — keep to 3 visible plus a "+N" overflow badge. */}
                  {dayEvents.length > 0 && (
                    <div style={{ marginTop: 2, display: "flex", flexWrap: "wrap", gap: 2, alignItems: "center" }}>
                      {dayEvents.slice(0, 3).map(ev => (
                        <span
                          key={ev.id} draggable={!ev.repeat}
                          onDragStart={e=>e.dataTransfer.setData("application/x-calendar-event",ev.id)}
                          title={`${ev.time ? ev.time + " " : ""}${ev.title}`}
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: "50%",
                            backgroundColor: "#ff453a",
                            display: "inline-block",
                          }}
                        />
                      ))}
                      {dayEvents.length > 3 && (
                        <span style={{ color: "rgba(255,255,255,0.45)", fontSize: 9, marginLeft: 2 }}>+{dayEvents.length - 3}</span>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div></>}
        </div>
      </div>

      {/* Status bar — total events overall (not just current month) so users
       *  always know they have data, even when navigating to empty months. */}
      <div style={{ borderTop: "1px solid rgba(255,255,255,0.08)", padding: "6px 16px", fontSize: 12, color: "rgba(255,255,255,0.4)", display: "flex", justifyContent: "space-between", backgroundColor: "rgba(20,24,40,.42)", flexShrink: 0 }}>
        <span>{selStr}</span>
        <span>{events.length === 0 ? t("cal.noEvents") : t("cal.eventCount", { n: String(events.length) })}</span>
      </div>
    </div>
  );
}
