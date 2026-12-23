"use client";

import { useEffect, useRef, useState } from "react";
import { openDB } from "idb";
import { useSystem, useT } from "@/contexts/SystemContext";
import { WALLPAPER_PRESETS } from "@/components/desktop/Wallpaper";

type Photo = { src?: string; title: string; album: string; background?: string; date?: number };

function library() {
  return openDB("k4rto.photos", 1, {
    upgrade(db) { db.createObjectStore("images", { autoIncrement: true }); },
  });
}

export default function Photos() {
  const zh = useSystem().lang === "zh";
  const t = useT();
  const [album, setAlbum] = useState("all");
  const [imports, setImports] = useState<Photo[]>([]);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [index, setIndex] = useState<number | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const viewer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const urls: string[] = [];
    async function read() {
      const db = await library();
      const files: File[] = await db.getAll("images").finally(() => db.close());
      if (!active) return;
      setImports(files.map(file => {
        const src = URL.createObjectURL(file);
        urls.push(src);
        return { src, title: file.name, date: file.lastModified, album: "local" };
      }).sort((a,b) => b.date - a.date));
    }
    read().catch(() => setFailed(true));
    return () => { active = false; urls.forEach(url => URL.revokeObjectURL(url)); };
  }, [revision]);

  async function add(files: File[]) {
    setFailed(false);
    const valid = files.filter(f => /^image\/(png|jpeg|webp|gif|avif)$/.test(f.type));
    if (valid.length !== files.length) setFailed(true);
    if (!valid.length) return;
    try {
      const db = await library();
      try {
        const tx = db.transaction("images", "readwrite");
        await Promise.all([tx.done, ...valid.map(file => tx.store.add(file))]);
      } finally { db.close(); }
      setAlbum("local");
      setRevision(r => r + 1);
    } catch { setFailed(true); }
  }

  const albums = [
    ["all", zh ? "图库" : "Library"], ["site", "K4RTO"],
    ["color", zh ? "壁纸配色" : "Palettes"], ["local", zh ? "本地导入" : "Imports"],
    ["time", zh ? "时间轴" : "Timeline"],
  ];
  const photos: Photo[] = [
    ...imports,
    { src: "/K4RTO/cat.png", title: zh ? "猫" : "Cat", album: "site" },
    { src: "/K4RTO/logo.jpg", title: "K4RTO", album: "site" },
    ...WALLPAPER_PRESETS.map(p => ({ title: t(p.labelKey), background: p.swatch, album: "color" })),
  ];
  const shown = photos.filter(p => album === "all" || album === "time" || album === p.album);
  const photo = index === null ? undefined : shown[index];
  const step = (n: number) => setIndex(i => ((i ?? 0) + n + shown.length) % shown.length);
  const close = () => {
    if (document.fullscreenElement === viewer.current && viewer.current) void document.exitFullscreen();
    setIndex(null);
  };
  function picture(p: Photo, full = false) {
    return p.src ? <img src={p.src} alt={p.title} className={full ? "w-full h-full object-contain" : "size-full object-cover"} /> :
      <div className="size-full" style={{ background: p.background }} />;
  }

  return <section className="relative h-full overflow-hidden bg-zinc-950 text-white text-xs">
    <div className="h-full overflow-auto">
    <nav className="sticky top-0 z-10 flex flex-wrap items-center gap-1 p-3 bg-zinc-900/95">
      {albums.map(([id, label]) => <button key={id} onClick={() => setAlbum(id)} className={`px-3 py-1.5 rounded-lg ${id === album ? "bg-blue-600" : "hover:bg-white/10"}`}>{label}</button>)}
      <label className="ml-auto cursor-pointer text-blue-300 px-2">＋ {zh ? "导入" : "Import"}
        <input data-command="import" type="file" className="sr-only" multiple accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={e => { void add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      </label>
    </nav>
    {failed && <p role="alert" className="p-3 text-amber-300">{zh ? "部分图片无法读取或保存，请检查格式和浏览器存储。" : "Some images could not be read or saved. Check format and browser storage."}</p>}
    {!shown.length && <p className="p-8">{zh ? "导入的照片仅保存在此浏览器。" : "Imported photos stay in this browser."}</p>}
    <div className="grid gap-3 p-4" style={{gridTemplateColumns:"repeat(auto-fill,minmax(135px,1fr))"}}>
      {shown.map((p,i) => <button key={p.src ?? p.title} onClick={() => { setIndex(i); requestAnimationFrame(() => viewer.current?.focus()); }} className="min-w-0 text-left">
        <div className="aspect-square rounded-xl overflow-hidden bg-white/5 hover:opacity-80">{picture(p)}</div>
        <div className="truncate mt-2">{p.title}</div>
        {album === "time" && <p className="opacity-60">{p.date != null ? new Date(p.date).toLocaleDateString(zh ? "zh-CN" : "en-US") : zh ? "站点素材 · 无日期" : "Site asset · Undated"}</p>}
      </button>)}
    </div>
    </div>
    {photo && <div ref={viewer} tabIndex={-1} className="absolute inset-0 z-20 bg-black flex flex-col outline-none" onKeyDown={e => {
      if (e.key === "Escape") close();
      if (e.key === "ArrowLeft") step(-1);
      if (e.key === "ArrowRight") step(1);
    }}>
      <div className="flex-1 min-h-0" style={{ touchAction: "pan-y pinch-zoom" }}
        onTouchStart={e => {
          const p = e.touches[0];
          swipe.current = e.touches.length === 1 ? { x: p.clientX, y: p.clientY } : null;
        }}
        onTouchCancel={() => { swipe.current = null; }}
        onTouchEnd={e => {
          const start = swipe.current;
          swipe.current = null;
          if (!start || e.touches.length || shown.length < 2) return;
          const dx = e.changedTouches[0].clientX - start.x;
          const dy = e.changedTouches[0].clientY - start.y;
          if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
        }}>{picture(photo,true)}</div>
      <div className="flex items-center gap-5 p-4 text-lg">
        <button aria-label={zh ? "上一张" : "Previous photo"} disabled={shown.length < 2} onClick={() => step(-1)}>‹</button><span className="truncate text-xs">{photo.title}</span><button aria-label={zh ? "下一张" : "Next photo"} disabled={shown.length < 2} onClick={() => step(1)}>›</button>
        <button aria-label={zh ? "切换全屏" : "Toggle fullscreen"} disabled={!document.fullscreenEnabled} className="ml-auto" onClick={() => document.fullscreenElement ? document.exitFullscreen() : viewer.current?.requestFullscreen?.().catch(() => setFailed(true))}>⛶</button>
        <button aria-label={zh ? "关闭照片" : "Close photo"} onClick={close}>×</button>
      </div>
    </div>}
  </section>;
}
