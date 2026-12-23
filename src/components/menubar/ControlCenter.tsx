"use client";

import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {useSystem} from "@/contexts/SystemContext";
import {useWindowManager} from "@/contexts/WindowManagerContext";

type Playback = {playing:boolean; seconds:number; duration:number};
type Panel = "controls"|"notifications";
export function ControlCenter({open}:{open:(app:string)=>void}) {
  const sys=useSystem(), zh=sys.lang==="zh";
  const {state}=useWindowManager();
  const [panel,setPanel]=useState<Panel|null>(null);
  const [brightness,light]=useState(100);
  const [volume,sound]=useState(0);
  const [items,setItems]=useState<{text:string;at:string}[]>([]);
  const [toast,show]=useState("");
  const [player,update]=useState<Playback|null>(null);
  const [timer,tick]=useState("");
  const [mounted,mount]=useState(false);
  const audio=useRef<AudioContext|null>(null);
  const closeTimer=useRef<number>(0);
  const control=zh?"控制中心":"Control Center", alerts=zh?"通知中心":"Notifications";
  const music=[...state.windows.values()].some(w=>w.appId==="music");

  function chime(level:number,notes=[660,880]){
    if(!level || sys.prefs.focus || !window.AudioContext) return;
    const ctx=audio.current ??= new AudioContext();
    void ctx.resume().catch(()=>{});
    notes.forEach((hz,i)=>{
      const osc=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+.085*i;
      osc.frequency.value=hz;
      g.gain.setValueAtTime(.0001,t);
      g.gain.exponentialRampToValueAtTime(level*.0009,t+.012);
      g.gain.exponentialRampToValueAtTime(.0001,t+.36);
      osc.connect(g).connect(ctx.destination);osc.start(t);osc.stop(t+.37);
    });
  }
  useEffect(()=>{
    mount(true);
    try{sound(Math.min(100,Math.max(0,Number(localStorage.getItem("os:volume"))||0)));}catch{}
    return ()=>{clearTimeout(closeTimer.current);void audio.current?.close();};
  },[]);
  useEffect(()=>{
    function notice(e:Event){
      const text=(e as CustomEvent).detail;
      if(typeof text!=="string" || !text) return;
      setItems(old=>[{text,at:new Date().toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})},...old].slice(0,30));
      show(text);clearTimeout(closeTimer.current);closeTimer.current=window.setTimeout(()=>show(""),4500);
      chime(volume);
    }
    function count(e:Event){tick(String((e as CustomEvent).detail||""));}
    function playback(e:Event){update((e as CustomEvent).detail);}
    function notifications(){setPanel("notifications");}
    function move(){chime(volume,[523,330]);}
    function play(){chime(volume,[440,554,659]);}
    function outside(e:Event){if(!(e.target as Element)?.closest?.("[data-center]"))setPanel(null);}
    function key(e:KeyboardEvent){if(e.key==="Escape")setPanel(null);}
    function download(e:MouseEvent){
      const anchor=(e.target as Element)?.closest?.("a[download]");
      if(anchor) notice(new CustomEvent("os:notice",{detail:(zh?"开始下载 ":"Download started · ")+anchor.getAttribute("download")}));
    }
    const handlers={ "os:move":move, "os:notifications":notifications, "os:notice":notice,"os:timer":count,"os:playback":playback,"os:chime":play,pointerdown:outside,keydown:key,click:download};
    for(const [k,v] of Object.entries(handlers)) window.addEventListener(k,v as EventListener);
    return ()=>{for(const [k,v] of Object.entries(handlers)) window.removeEventListener(k,v as EventListener);};
  });
  function toggle(name:Panel){setPanel(old=>old===name?null:name);}
  function launch(id:string){setPanel(null);open(id);}
  const time=(s:number)=>Math.floor(s/60)+":"+String(s%60).padStart(2,"0");
  const activity=toast||timer||(player?.playing?"♫  "+time(player.seconds)+" / "+time(player.duration):"");

  return <>
    <button data-center title={control} aria-label={control} aria-expanded={panel==="controls"} className="px-1" onClick={()=>toggle("controls")}>
      <svg width="19" height="18" viewBox="0 0 20 18" fill="none" stroke="currentColor" strokeWidth="1.4"><rect x="1" y="2" width="18" height="5.5" rx="3"/><rect x="1" y="10.5" width="18" height="5.5" rx="3"/><circle cx="5" cy="4.8" r="1" fill="white"/><circle cx="15" cy="13.2" r="1" fill="white"/></svg>
    </button>
    <button data-center title={alerts} aria-label={alerts} aria-expanded={panel==="notifications"} className="relative px-1" onClick={()=>toggle("notifications")}>
      <svg width="16" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 15q2-3 2-7a5 5 0 0 1 10 0q0 4 2 7ZM8 17q2 3 4 0"/></svg>
      {!!items.length && <i className="absolute right-0 top-0 size-2 rounded-full bg-orange-400"/>}
    </button>
    {mounted && createPortal(<>
      <div className="pointer-events-none fixed inset-0 z-[19000] bg-black" style={{opacity:1-brightness/100}}/>
      {!sys.prefs.focus && activity && <button data-center className="os-island" onClick={()=>toast?toggle("notifications"):launch(timer?"clock":"music")}>{activity}</button>}
      {panel && <section data-center role="dialog" aria-label={panel==="controls"?control:alerts} className="system-popover os-controls">
        <header className="flex items-center justify-between"><strong>{panel==="controls"?control:alerts}</strong>
          <button aria-label={zh?"关闭":"Close"} onClick={()=>setPanel(null)}>×</button></header>
        {panel==="controls"?<>
          <div className="control-options grid grid-cols-2 gap-2">
            <button aria-pressed={sys.prefs.focus} onClick={()=>sys.configure({focus:!sys.prefs.focus})}>☾　{zh?"专注模式":"Focus"}</button>
            <button aria-pressed={sys.resolvedTheme==="dark"} onClick={()=>sys.setTheme(sys.resolvedTheme==="dark"?"light":"dark")}>◐　{zh?"深色模式":"Dark mode"}</button>
            <button aria-pressed={sys.prefs.reduceMotion} onClick={()=>sys.configure({reduceMotion:!sys.prefs.reduceMotion})}>{zh?"减少动态效果":"Reduce motion"}</button>
            <button onClick={()=>launch("settings")}>{zh?"系统设置":"Settings"} ↗</button>
          </div>
          <label>{zh?"页面亮度":"Page brightness"} · {brightness}%<input type="range" min="40" max="100" value={brightness} onChange={e=>light(+e.target.value)}/></label>
          <label>{zh?"提示音量":"Sound effects"} · {volume}%<input type="range" min="0" max="100" value={volume} onChange={e=>{sound(+e.target.value);try{localStorage.setItem("os:volume",e.target.value);}catch{}}} onPointerUp={()=>chime(volume)} onKeyUp={()=>chime(volume)}/></label>
          <div className="control-player flex gap-2"><button className="grow text-left" onClick={()=>launch("music")}>♫　Spotify {music&&player?" · "+time(player.seconds):" ↗"}</button>
          {music && player && <button onClick={()=>window.dispatchEvent(new Event("os:toggle"))}>{player.playing?(zh?"暂停":"Pause"):(zh?"播放":"Play")}</button>}</div>
        </>:<>
          {!items.length && <p className="my-5 text-center opacity-70">{zh?"暂无新通知":"No new notifications"}</p>}
          {items.map((n,i)=><p key={i} className="rounded-xl bg-white/10 p-3"><time className="float-right ml-2 text-xs opacity-70">{n.at}</time>{n.text}</p>)}
          <div className="flex justify-between"><button onClick={()=>launch("calendar")}>{zh?"日历":"Calendar"} ↗</button>
          {!!items.length && <button onClick={()=>{setItems([]);show("");}}>{zh?"清除":"Clear"}</button>}</div>
        </>}
      </section>}
    </>,document.body)}
  </>;
}
