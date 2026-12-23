"use client";

import { useEffect, useState } from "react";
import { useSystem } from "@/contexts/SystemContext";

const conditions = ["clear", "sun", "rain", "snow"] as const;
type Condition = typeof conditions[number];

export default function Weather() {
  const zh = useSystem().lang === "zh";
  const [now, setNow] = useState(() => new Date());
  const [scene, setScene] = useState<Condition>("clear");
  const [applied, setApplied] = useState<Condition>();
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10000);
    return () => clearInterval(timer);
  }, []);
  const names = zh ? ["晴空", "阳光", "降雨", "飘雪"] : ["Clear", "Sunshine", "Rain", "Snow"];
  const hour = now.getHours();
  const night = (hour < 6 || hour >= 19) && scene !== "sun";
  const sky = night ? "#0d1937, #42487b" : scene === "rain" ? "#22344b, #778d9c" :
    scene === "snow" ? "#526c93, #d8edff" : hour === 6 || hour === 18 ? "#4d539c, #f59778" : "#146ac0, #8ad9ff";
  return <section className="relative isolate h-full overflow-auto text-white text-center" style={{background:`linear-gradient(${sky})`}}>
    <style>{`@media(prefers-reduced-motion:no-preference){
      @keyframes skyFall {from{top:-10%}to{top:105%;transform:translateX(-25px)}}
      @keyframes skyGlow {to{transform:scale(1.12);opacity:.7}}
      .sky-drop{animation:skyFall linear infinite}
      .sky-orb{animation:skyGlow 5s ease-in-out infinite alternate}
    }`}</style>
    <div aria-hidden className="absolute inset-0 overflow-hidden -z-10">
      <div className="sky-orb absolute rounded-full size-24" style={{
        left: night ? "74%" : `${12 + hour * 2.7}%`, top: "15%", background: night ? "#e1e6ff" : "#ffecaa",
        boxShadow: "0 0 65px 18px #fff6ca90", opacity: scene === "rain" || scene === "snow" ? .25 : 1,
      }}/>
      {[0,1,2].map(i => <div key={i} className="absolute inset-x-0 bottom-0 bg-slate-950/25" style={{
        height: (50 - i * 11) + "%", transform: i === 1 ? "scaleX(-1)" : "",
        clipPath:"polygon(0 45%,16% 10%,28% 35%,48% 5%,72% 50%,92% 22%,100% 30%,100% 100%,0 100%)",
      }} />)}
      {(scene === "rain" || scene === "snow" || night) && Array.from({length:85}, (_,i) =>
        <i key={i} className={`absolute bg-white rounded-full ${scene !== "clear" ? "sky-drop" : ""}`} style={{
          left: (i * 41 % 103) + "%", top: (i * 23 % 100) + "%", width: scene === "snow" ? 5 : 1.5,
          height: scene === "rain" ? 19 : scene === "snow" ? 5 : 2, opacity: .3 + (i % 7)/12,
          animationDelay: -i * .37 + "s", animationDuration: (scene === "snow" ? 5 + i % 5 : .65 + (i % 4)/8) + "s",
        }} />)}
    </div>
    <div className="min-h-full flex flex-col items-center justify-between p-6 gap-6">
      <div className="drop-shadow-lg">
        <p className="text-sm tracking-wide">{zh ? "本地时间 · 天气模拟" : "Local time · Weather simulation"}</p>
        <div className="text-6xl font-extralight my-3 tabular-nums">{now.toLocaleTimeString(zh ? "zh-CN" : "en-GB", {hour:"2-digit",minute:"2-digit",hour12:false})}</div>
        <p>{names[conditions.indexOf(scene)]}</p>
      </div>
      <div className="p-3 rounded-2xl bg-slate-950/40 backdrop-blur-lg text-sm">
        <div className="flex flex-wrap justify-center gap-1">{conditions.map((key,i) => <button key={key} onClick={() => setScene(key)} className={`px-3 py-2 rounded-lg ${scene === key ? "bg-white/25" : "hover:bg-white/10"}`}>{names[i]}</button>)}</div>
        <button data-command="apply" className="mt-2 p-2 text-sky-100" onClick={() => {
          window.dispatchEvent(new CustomEvent("os:weather", { detail: scene }));
          setApplied(scene);
        }}>{applied === scene ? zh ? "已发送至桌面 ✓" : "Sent to desktop ✓" : zh ? "应用到桌面" : "Apply to desktop"}</button>
      </div>
    </div>
  </section>;
}
