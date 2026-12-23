"use client";

import { useEffect, useRef, useState } from "react";
import { useSystem } from "@/contexts/SystemContext";

const cities: [string, string, number, number][] = [
  ["Shanghai","上海",31.23,121.47], ["Tokyo","东京",35.68,139.69], ["Singapore","新加坡",1.35,103.82],
  ["Sydney","悉尼",-33.87,151.21], ["London","伦敦",51.51,-.13], ["Nairobi","内罗毕",-1.29,36.82],
  ["New York","纽约",40.71,-74.01], ["San Francisco","旧金山",37.77,-122.42], ["São Paulo","圣保罗",-23.55,-46.63],
];

// Stylized land silhouettes sampled on a geographic grid.
const regions = [
  [[-168,65],[-145,72],[-100,72],[-60,55],[-80,26],[-80,8],[-106,20],[-125,48],[-135,59]],
  [[-80,10],[-63,11],[-35,-7],[-52,-32],[-70,-56],[-75,-15]],
  [[-53,60],[-72,79],[-18,82],[-28,65]],
  [[-18,17],[-6,36],[12,37],[33,30],[51,10],[31,-33],[17,-35],[9,0],[-11,4]],
  [[-10,37],[-8,51],[23,70],[95,76],[175,65],[141,46],[121,35],[103,7],[91,23],[77,8],[63,25],[49,14],[34,33],[18,43]],
  [[113,-23],[132,-12],[143,-13],[155,-27],[146,-39],[131,-32],[114,-35]],
  [[96,5],[126,0],[146,-8],[110,-8]], [[129,32],[145,44],[141,34]],
];
const rad = Math.PI / 180;
const land: [number,number][] = [];
for (let lat=-55; lat<82; lat+=3) {
  for (let lon=-180; lon<180; lon+=3) {
    if (regions.some(poly => {
      let inside = false;
      poly.forEach(([x,y],i) => {
        const [a,b] = poly[(i+1) % poly.length];
        if ((y > lat) !== (b > lat) && lon < (a-x)*(lat-y)/(b-y)+x) inside = !inside;
      });
      return inside;
    })) land.push([lat,lon]);
  }
}

export default function Maps() {
  const zh = useSystem().lang === "zh";
  const [angle, setAngle] = useState(115);
  const drag = useRef<{ x: number; angle: number } | null>(null);
  const moved = useRef(false);
  const [spin, setSpin] = useState(false);
  const [selected, setSelected] = useState(0);
  const [saved, setSaved] = useState<string[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    setSpin(!matchMedia("(prefers-reduced-motion: reduce)").matches);
    try {
      const list = JSON.parse(localStorage.getItem("k4rto.footprints") ?? "[]");
      if (Array.isArray(list)) setSaved(list.filter(v => typeof v === "string"));
    } catch { setError(true); }
  }, []);
  useEffect(() => {
    if (!spin) return;
    const timer = setInterval(() => setAngle(a => (a + .32) % 360), 50);
    return () => clearInterval(timer);
  }, [spin]);

  function project(lat: number, lon: number) {
    const d = (lon-angle)*rad;
    if (Math.cos(d) <= 0) return null;
    return [150+143*Math.cos(lat*rad)*Math.sin(d),150-143*Math.sin(lat*rad)];
  }
  function focusCity(i: number) {
    setSpin(false);
    setAngle(cities[i][3]);
    setSelected(i);
  }
  const [id,cn,lat,lon] = cities[selected];
  const visited = saved.includes(id);
  function toggle() {
    const next = visited ? saved.filter(v => v !== id) : [...saved,id];
    try {
      localStorage.setItem("k4rto.footprints", JSON.stringify(next));
      setSaved(next);
      setError(false);
    } catch { setError(true); }
  }
  return <section className="h-full overflow-auto text-white text-sm flex flex-wrap items-center gap-4 p-4" style={{background:"radial-gradient(circle at 32% 40%,#1c4360,#080d1a 70%)"}}>
    <div className="flex-1 min-w-[215px]">
      <svg viewBox="0 0 300 300" className="w-full max-h-[450px]" style={{ touchAction: "pan-y pinch-zoom" }}
        onPointerDown={e => {
          moved.current = false;
          drag.current = e.isPrimary && e.pointerType === "touch" ? { x: e.clientX, angle } : null;
        }}
        onPointerMove={e => {
          const start = drag.current;
          if (!start || !e.isPrimary) return;
          const dx = e.clientX - start.x;
          if (!moved.current && Math.abs(dx) < 8) return;
          moved.current = true;
          setSpin(false);
          const longitude = start.angle - dx * 180 / e.currentTarget.clientWidth;
          setAngle(((longitude % 360) + 540) % 360 - 180);
        }}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}>
        <circle cx="150" cy="150" r="144" stroke="#76d8ef" fill="#153450"/>
        {[.3,.6,.85].map(k => <ellipse key={k} cx="150" cy="150" rx={143*k} ry="143" stroke="#ffffff20" fill="none"/>)}
        <path fill="#7edecb" d={land.map(([a,b]) => {
          const point = project(a,b);
          return point ? `M${point[0].toFixed(1)},${point[1].toFixed(1)}h2.6v2.6h-2.6Z` : "";
        }).join("")}/>
        {cities.map(([name,local,a,b],i) => {
          const point = project(a,b);
          return point && <circle key={name} cx={point[0]} cy={point[1]} r={i === selected ? 6 : 4} stroke="white" strokeWidth="1.5" fill={saved.includes(name) ? "#fbbf24" : "#f34c65"} className="cursor-pointer" onClick={() => { if (!moved.current) focusCity(i); }}><title>{zh ? local : name}</title></circle>;
        })}
      </svg>
      <div className="flex gap-3 justify-center items-center mt-3">
        <button data-command="rotate" onClick={() => setSpin(v => !v)}>{spin ? zh ? "暂停" : "Pause" : zh ? "旋转" : "Rotate"}</button>
        <input aria-label={zh ? "经度" : "Longitude"} type="range" min="-180" max="180" step=".01" value={(angle+540)%360-180} onChange={e => { setSpin(false); setAngle(+e.target.value); }}/>
      </div>
    </div>
    <aside className="flex-1 max-w-[310px] min-w-[185px] bg-white/5 rounded-2xl p-4">
      <p className="text-xs tracking-wider text-teal-300">{zh ? "本地足迹" : "LOCAL FOOTPRINTS"} · {saved.length}</p>
      <h2 className="text-2xl mt-2">{zh ? cn : id}</h2>
      <p className="text-xs text-slate-300 my-2">{lat}°, {lon}°</p>
      <button data-command="visit" onClick={toggle} className="bg-teal-200 text-slate-950 rounded-lg px-3 py-2">{visited ? zh ? "✓ 已到访 · 取消" : "✓ Visited · Undo" : zh ? "＋ 标记到访" : "＋ Mark visited"}</button>
      {error && <p role="alert">{zh ? "本地存储不可用" : "Local storage unavailable"}</p>}
      <div className="mt-4 flex flex-wrap gap-1">{cities.map(([name,local],i) => <button key={name} onClick={() => focusCity(i)} className={`rounded-md py-1 px-2 text-xs ${i === selected ? "bg-white/25" : "bg-white/5"}`}>{saved.includes(name) && "★ "}{zh ? local : name}</button>)}</div>
    </aside>
  </section>;
}
