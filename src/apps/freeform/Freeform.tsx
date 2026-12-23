"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useSystem } from "@/contexts/SystemContext";

type Point = { x: number; y: number };
type Note = Point & { text: string };
type Board = { notes: Note[]; lines: Point[][]; links: [number, number][] };
const key = "k4rto.freeform.v1";
const colors = ["#ffea90","#b8efdb","#ead2ff","#ffccbd"];

function paint(ctx: CanvasRenderingContext2D, board: Board, origin: Point, scale: number) {
  ctx.setTransform(scale, 0, 0, scale, origin.x, origin.y);
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#7083bb";
  for (const [a,b] of board.links) {
    const from = board.notes[a], to = board.notes[b];
    ctx.beginPath();
    ctx.moveTo(from.x+80,from.y+60);
    ctx.lineTo(to.x+80,to.y+60);
    ctx.stroke();
  }
  ctx.strokeStyle = "#2542bb";
  for (const line of board.lines) {
    ctx.beginPath();
    for (const p of line) ctx.lineTo(p.x,p.y);
    ctx.stroke();
  }
  board.notes.forEach(({x,y,text},i) => {
    ctx.fillStyle = colors[i%colors.length];
    ctx.fillRect(x,y,160,120);
    ctx.fillStyle = "#212333";
    ctx.font = "15px system-ui";
    let row = "", baseline = y + 25;
    for (const char of text) {
      if (char === "\n" || ctx.measureText(row + char).width > 140) {
        ctx.fillText(row,x+10,baseline);
        row = "";
        baseline += 19;
        if (baseline > y+105) { ctx.fillText("…",x+138,y+105); return; }
      }
      if (char !== "\n") row += char;
    }
    ctx.fillText(row,x+10,baseline);
  });
}

export default function Freeform() {
  const zh = useSystem().lang === "zh";
  const [board, setBoard] = useState<Board>({notes:[],lines:[],links:[]});
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [origin, setOrigin] = useState({x:0,y:0});
  const [mode, setMode] = useState("move");
  const [start, setStart] = useState<number | null>(null);
  const [edit, setEdit] = useState<number | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ index: number; last: Point; pointer: number; distance:number } | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const data: Board = JSON.parse(raw);
        if (![data.notes,data.lines,data.links].every(Array.isArray)) throw Error();
        setBoard(data);
      }
      setReady(true);
    } catch { setError(true); }
  }, []);
  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(key, JSON.stringify(board)); setError(false); }
    catch { setError(true); }
  }, [board,ready]);

  useEffect(() => {
    const el = canvas.current!;
    function render() {
      const ratio = Math.min(2,window.devicePixelRatio);
      el.width = el.clientWidth * ratio;
      el.height = el.clientHeight * ratio;
      paint(el.getContext("2d")!,board,{x:origin.x*ratio,y:origin.y*ratio},ratio);
    }
    render();
    const observer = new ResizeObserver(render);
    observer.observe(el);
    return () => observer.disconnect();
  }, [board,origin]);

  function position(e: PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return {x:e.clientX-rect.left-origin.x, y:e.clientY-rect.top-origin.y};
  }
  function begin(e: PointerEvent<HTMLCanvasElement>) {
    if (drag.current || e.button !== 0) return;
    const p = position(e);
    const index = board.notes.findLastIndex(n => p.x>=n.x && p.x<=n.x+160 && p.y>=n.y && p.y<=n.y+120);
    if (mode === "link") {
      if (start !== null && index >= 0 && start !== index) {
        setBoard({...board,links:[...board.links,[start,index]]});
        setStart(null);
      } else setStart(index < 0 ? null : index);
      return;
    }
    if (mode === "draw") setBoard({...board,lines:[...board.lines,[p]]});
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {index,distance:0,last:{x:e.clientX,y:e.clientY},pointer:e.pointerId};
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const action = drag.current;
    if (!action || action.pointer !== e.pointerId) return;
    const dx = e.clientX - action.last.x, dy = e.clientY - action.last.y;
    action.distance+=Math.hypot(dx,dy);
    action.last = {x:e.clientX,y:e.clientY};
    if (mode === "draw") {
      const point = position(e);
      setBoard(b => ({...b, lines:[...b.lines.slice(0,-1),[...b.lines[b.lines.length-1],point]]}));
    } else if (action.index < 0) setOrigin(o => ({x:o.x+dx,y:o.y+dy}));
    else setBoard(b => ({...b,notes:b.notes.map((n,i) => i===action.index ? {...n,x:n.x+dx,y:n.y+dy} : n)}));
  }

  function download() {
    let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity;
    function include(p: Point) {
      x = Math.min(x,p.x); y = Math.min(y,p.y);
      right = Math.max(right,p.x); bottom = Math.max(bottom,p.y);
    }
    board.lines.forEach(line => line.forEach(include));
    board.notes.forEach(n => { include(n); include({x:n.x+160,y:n.y+120}); });
    if (!Number.isFinite(x)) return;
    const el = document.createElement("canvas");
    const scale = Math.min(2,4096 / Math.max(right-x+48,bottom-y+48));
    el.width = Math.ceil((right-x+48)*scale);
    el.height = Math.ceil((bottom-y+48)*scale);
    const ctx = el.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0,0,el.width,el.height);
    paint(ctx,board,{x:(24-x)*scale,y:(24-y)*scale},scale);
    const link = document.createElement("a");
    link.download = "Freeform.png";
    link.href = el.toDataURL();
    link.click();
    window.dispatchEvent(new CustomEvent("os:notice",{detail:(zh?"开始下载 ":"Download started · ")+link.download}));
  }
  const note = edit === null ? null : board.notes[edit];
  const modes = [["move",zh ? "移动" : "Move"],["draw",zh ? "画笔" : "Draw"],["link",zh ? "连线" : "Connect"]];
  return <section className="h-full flex flex-col text-xs bg-white text-slate-800">
    <nav className="flex flex-wrap gap-2 items-center p-3 border-b border-slate-200">
      <button data-command="note" className="bg-amber-200 rounded-lg p-2" onClick={() => {
        const offset = board.notes.length % 6 * 18;
        setEdit(board.notes.length);
        setMode("move");
        setStart(null);
        setBoard({...board,notes:[...board.notes,{text:"",x:32+offset-origin.x,y:32+offset-origin.y}]});
      }}>＋ {zh ? "便签" : "Note"}</button>
      {modes.map(([id,label]) => <button key={id} onClick={() => {setMode(id); setStart(null);}} className={`rounded-lg p-2 ${mode === id ? "bg-blue-600 text-white" : "hover:bg-slate-100"}`}>{label}</button>)}
      <button data-command="home" onClick={() => setOrigin({x:0,y:0})}>{zh ? "原点" : "Home"}</button>
      <button data-command="export" className="ml-auto text-blue-700 disabled:opacity-40" disabled={!board.lines.length && !board.notes.length} onClick={download}>{zh ? "导出" : "Export"} PNG ↓</button>
    </nav>
    <div className="flex-1 min-h-0 relative overflow-hidden">
      <canvas ref={canvas} className="absolute inset-0 size-full touch-none" style={{cursor:mode==="move"?"grab":"crosshair",backgroundImage:"radial-gradient(#c7d2e3 1px,transparent 1px)",backgroundSize:"20px 20px",backgroundPosition:`${origin.x}px ${origin.y}px`}}
        onPointerUp={e=>{
          const current=drag.current;
          if(mode==="move" && e.pointerType==="touch" && current?.pointer===e.pointerId &&
            current.distance<6 && current.index>=0) setEdit(current.index);
        }}
        onPointerDown={begin} onPointerMove={move} onLostPointerCapture={() => { drag.current=null; }}
        onDoubleClick={e => {
          if (mode !== "move") return;
          const {offsetX:x,offsetY:y} = e.nativeEvent;
          const index = board.notes.findLastIndex(n => x>=n.x+origin.x && x<=n.x+origin.x+160 && y>=n.y+origin.y && y<=n.y+origin.y+120);
          if (index>=0) setEdit(index);
        }}/>
      {note && <textarea autoFocus className="absolute resize-none p-2 text-[15px] leading-[19px] outline-blue-500 select-text" style={{width:160,height:120,left:note.x+origin.x,top:note.y+origin.y,background:colors[edit!%colors.length]}}
        aria-label={zh ? "便签内容" : "Note text"} value={note.text} onBlur={() => setEdit(null)} onKeyDown={e => {if(e.key==="Escape") setEdit(null);}}
        onChange={e => setBoard({...board,notes:board.notes.map((n,i) => i===edit ? {...n,text:e.target.value} : n)})}/>}
    </div>
    <footer className="px-3 py-2 text-slate-500">{error ? zh ? "无法保存到浏览器，请导出" : "Local save unavailable. Export your board." :
      mode === "link" ? start === null ? zh ? "选择起点便签" : "Choose the first note" : zh ? "选择终点便签" : "Choose the second note" :
      zh ? "拖动画布平移 · 双击编辑便签 · 本地自动保存" : "Drag to pan · Double-click to edit · Local autosave"}</footer>
  </section>;
}
