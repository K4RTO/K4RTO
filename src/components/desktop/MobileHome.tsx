"use client";

import { useRef, useState } from "react";
import { GitHubIcon } from "@/components/shared/GitHubIcon";
import { WallpaperSample } from "./WallpaperSample";
import { AppIcon } from "@/components/shared/AppIcon";
import { ControlCenter } from "@/components/menubar/ControlCenter";
import { useSystem, useT } from "@/contexts/SystemContext";

const pages = [
  ["photos","maps","weather","notes","terminal","calendar","clock","arcade","vscode","freeform","settings"],
  ["textedit","calculator","preview","word","game2048","minesweeper","snake","tetris"],
];
const pinned = ["finder","safari","music"];

export function Featured() {
  const {lang,wallpaper} = useSystem();
  return <a className="mist-feature" href="https://github.com/K4RTO" target="_blank" rel="noopener noreferrer">
    <span className="studio-scene" aria-hidden>
      <span className="studio-screen"><WallpaperSample id={wallpaper}/></span>
    </span>
    <span className="studio-label"><GitHubIcon/>GitHub</span>
    <strong>K4RTO</strong>
    <span className="studio-cta">{lang==="zh" ? "探索我的作品" : "Explore my work"} <span aria-hidden>↗</span></span>
  </a>;
}

export function MobileHome({open, search, inactive}:{
  open:(app:string,meta?:Record<string,string>)=>void;
  search:()=>void;
  inactive:boolean;
}) {
  const {lang,setLang,prefs} = useSystem();
  const zh = lang === "zh";
  const t = useT();
  const track = useRef<HTMLDivElement>(null);
  const [page,setPage] = useState(0);
  function icon(id:string, label=true) {
    const name = t("dock."+id);
    const caption = id==="settings" ? (zh?"设置":"Settings") : id==="vscode" ? "Code" : name;
    return <button key={id} aria-label={name} onClick={()=>open(id)}>
      <AppIcon id={id} size={54} />
      {label && <span>{caption}</span>}
    </button>;
  }
  return <main className="mobile-home" inert={inactive}>
    <header><strong>K4RTO</strong>
      <button onClick={()=>setLang(zh?"en":"zh")}>{zh?"EN":"中"}</button>
      <ControlCenter open={open}/>
    </header>
    <Featured />
    <div className="home-shortcuts">
      <button onClick={()=>open("preview",{fileName:"Resume.pdf",publicPath:"/K4RTO/Resume.pdf",filePath:"/K4RTO/Resume.pdf"})}>
        <svg viewBox="0 0 24 24"><path d="M5 2h9l5 5v15H5zM14 2v6h5M9 13h6m-6 4h6"/></svg>{zh?"简历":"Résumé"}
      </button>
      <a href="mailto:k4rtol@163.com"><svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="m3 6 9 7 9-7"/></svg>{zh?"联系我":"Contact"}</a>
    </div>
    <div className="home-pages" ref={track} onScroll={e=>{
      const el=e.currentTarget;
      if(el.clientWidth) setPage(Math.round(el.scrollLeft/el.clientWidth));
    }}>
      {pages.map((ids,i)=><section key={i}>{ids.map(id=>icon(id))}</section>)}
    </div>
    <div className="home-dots">{pages.map((_,i)=>
      <button key={i} aria-label={(zh?"第 ":"Page ")+(i+1)+(zh?" 页":"")} aria-current={page===i}
        onClick={()=>track.current?.scrollTo({left:i*track.current.clientWidth,behavior:prefs.reduceMotion||matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"})}/>)}</div>
    <nav>{pinned.map(id=>icon(id,false))}
      <button aria-label={zh?"搜索":"Search"} onClick={search}>
        <svg viewBox="0 0 54 54" width="54" height="54" fill="none" stroke="white" strokeWidth="3"><circle cx="23" cy="23" r="13"/><path d="m33 33 11 11" strokeLinecap="round"/></svg>
      </button>
    </nav>
  </main>;
}
