"use client";

import { Fragment, useId, useCallback, useRef, useState, useEffect } from "react";
import { getApp } from "@/apps/registry";
import Image from "next/image";
import { useProcesses } from "@/contexts/ProcessContext";
import { useWindowManager } from "@/contexts/WindowManagerContext";
import { useT, useSystem } from "@/contexts/SystemContext";
import { useFileSystemOptional } from "@/contexts/FileSystemContext";
import { ContextMenu, type MenuItem as CtxMenuItem } from "@/components/shared/ContextMenu";

const TRASH_DIR = "/Users/guest/.Trash";
const DOWNLOADS_DIR = "/Users/guest/Downloads";

// Work in untransformed strip coordinates. Include separators so they move
// with their neighbours, but never magnify them.
function dockOffsets(centers: (number | null)[], x: number) {
  const widths = centers.map(center => {
    if (center === null) return 0;
    const distance = Math.abs(center - x);
    return distance >= MAG_RANGE ? 0 :
      (MAX_SIZE - BASE_SIZE) * Math.cos(distance / MAG_RANGE * Math.PI / 2);
  });
  const extra = widths.reduce((sum, width) => sum + width, 0);
  let edge = -extra / 2;
  const offsets = widths.map(width => {
    const shift = Math.round((edge + width / 2) * 1000) / 1000;
    edge += width;
    return { shift, width };
  });
  return { extra, offsets };
}

function useDockMagnification(magnify: boolean, reduced: boolean, scrolling: boolean, layout: string) {
  const dockRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dock = dockRef.current!;
    const strip = dock.querySelector<HTMLElement>(".dock-strip")!;
    const glass = dock.querySelector<HTMLElement>(".dock-glass")!;
    const media = window.matchMedia("(prefers-reduced-motion: reduce), (hover: none)");
    if (reduced) return;
    let frame = 0;
    let pointer = 0;
    let hovered: HTMLElement | null = null;
    let slots: HTMLElement[] = [];
    let centers: (number | null)[] = [];
    let left = 0, width = 0;

    function reset() {
      cancelAnimationFrame(frame);
      frame = 0;
      glass.style.removeProperty("transform");
      slots.forEach(slot => {
        slot.style.removeProperty("transform");
        slot.style.removeProperty("--dock-scale");
        slot.style.removeProperty("--lift");
      });
      slots = [];
      hovered = null;
    }

    function shine(item: HTMLElement, fraction: number) {
      item.style.setProperty("--tilt", (fraction - .5) * 18 + "deg");
      item.style.setProperty("--shine-x", fraction * 100 + "%");
    }
    function draw() {
      frame = 0;
      if (scrolling || !magnify) {
        if (hovered) {
          const rect = hovered.getBoundingClientRect();
          shine(hovered, (pointer - rect.left) / rect.width);
        }
        return;
      }
      if (!slots.length) {
        const rect = strip.getBoundingClientRect();
        left = rect.left;
        width = rect.width;
        slots = Array.from(strip.children) as HTMLElement[];
        centers = slots.map(slot => slot.hasAttribute("data-divider") ? null :
          slot.offsetLeft + slot.offsetWidth / 2);
      }
      const x = pointer - left;
      const { extra, offsets } = dockOffsets(centers, x);
      const stretch = extra ? `scaleX(${1 + extra / width})` : "";
      if (glass.style.transform !== stretch) glass.style.transform = stretch;
      slots.forEach((slot, i) => {
        const { shift, width: growth } = offsets[i];
        const move = shift ? `translateX(${shift}px)` : "";
        if (slot.style.transform !== move) slot.style.transform = move;
        const lift = growth ? growth + "px" : "";
        if (slot.style.getPropertyValue("--lift") !== lift) {
          slot.style.setProperty("--lift", lift);
          slot.style.setProperty("--dock-scale", growth ? String(1 + growth / BASE_SIZE) : "");
        }
        if (hovered && slot.contains(hovered)) {
          const fraction = .5 + (x - centers[i]! - shift) / (BASE_SIZE + growth);
          shine(hovered, fraction);
        }
      });
    }
    function move(event: MouseEvent) {
      if (media.matches) return;
      pointer = event.clientX;
      hovered = (event.target as Element).closest("[data-dock-item]");
      if (!frame) frame = requestAnimationFrame(draw);
    }
    dock.addEventListener("mousemove", move);
    dock.addEventListener("mouseleave", reset);
    window.addEventListener("resize", reset);
    media.addEventListener("change", reset);
    return () => {
      reset();
      dock.removeEventListener("mousemove", move);
      dock.removeEventListener("mouseleave", reset);
      window.removeEventListener("resize", reset);
      media.removeEventListener("change", reset);
    };
  }, [magnify, reduced, scrolling, layout]);
  return dockRef;
}

// --- Dock Item ---
let warmed = false;
function warmMusic() {
  if (warmed) return;
  warmed = true;
  for (const href of ["https://open.spotify.com", "https://embed-cdn.spotifycdn.com"]) {
    const link = document.createElement("link");
    link.rel = "preconnect";
    link.href = href;
    document.head.appendChild(link);
  }
  void import("@/apps/music/Music").catch(() => { warmed = false; });
}

interface DockItemProps {
  reorder?: React.HTMLAttributes<HTMLDivElement>;
  warm?: () => void;
  name: string;
  icon?: string;
  svgIcon?: React.ReactNode;
  isRunning?: boolean;
  onClick?: () => void;
  onContextMenu?: (x: number, y: number) => void;
  baseSize: number;
}

// Space reserved at the bottom of each DockItem for the running indicator dot
const DOT_AREA = 14;

function DockItem({ reorder, warm, name, icon, svgIcon, isRunning, onClick, onContextMenu, baseSize }: DockItemProps) {
  const hold=useRef(0);
  const held=useRef(false);
  useEffect(()=>()=>clearTimeout(hold.current),[]);
  const [showTooltip, setShowTooltip] = useState(false);
  const iconPx = Math.round(baseSize * .98);

  return (
    <div
      {...reorder}
      data-dock-item
      role="button"
      tabIndex={0}
      aria-label={name}
      className="relative flex-shrink-0 cursor-pointer"
      style={{ width: baseSize, height: baseSize + DOT_AREA }}
      onFocus={warm}
      onPointerEnter={warm}
      onMouseEnter={(event) => {
        const scrolling = !!event.currentTarget.closest("[data-scroll]");
        event.currentTarget.title = scrolling ? name : "";
        setShowTooltip(!scrolling);
      }}
      onMouseLeave={() => setShowTooltip(false)}
      onPointerDown={e=>{
        held.current=false;
        if(e.pointerType!=="touch" || !onContextMenu)return;
        const {clientX,clientY}=e;
        hold.current=window.setTimeout(()=>{held.current=true;onContextMenu(clientX,clientY);},520);
      }}
      onPointerCancel={()=>clearTimeout(hold.current)}
      onPointerUp={()=>clearTimeout(hold.current)}
      onClick={()=>{if(!held.current)onClick?.();held.current=false;}}
      onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick?.(); } }}
      onContextMenu={e => { clearTimeout(hold.current); e.preventDefault(); setShowTooltip(false); onContextMenu?.(e.clientX, e.clientY); }}
    >
      {showTooltip && (
        <div
          className="glass-surface glass-thin glass-radius-tooltip absolute px-3 py-1 text-xs font-medium whitespace-nowrap pointer-events-none"
          style={{ bottom: baseSize + DOT_AREA + 6, left: "50%", transform: "translate(-50%, calc(0px - var(--lift, 0px)))", color: "rgba(255,255,255,0.95)", zIndex: 9999 }}
        >
          {name}
        </div>
      )}
      {/* Icon — sits above the dot area */}
      <div
        className="absolute left-1/2 -translate-x-1/2 flex items-center justify-center"
        style={{ bottom: DOT_AREA, width: baseSize, height: baseSize, transformOrigin: "bottom center", transform: "scale(var(--dock-scale, 1))" }}
      >
        {icon ? (
          <Image
            src={`/System/Icons/96x96/${icon}`}
            alt={name}
            width={iconPx}
            height={iconPx}
            draggable={false}
            className="drop-shadow-lg"
            style={{ width: iconPx, height: iconPx, maxWidth: "none", objectFit: "contain" }}
          />
        ) : (
          <div className="dock-art">{svgIcon}</div>
        )}
      </div>
      {/* Running dot — sits inside the dot area at the bottom */}
      {isRunning && (
        <div
          className="absolute w-1 h-1 rounded-full bg-white/80"
          style={{ bottom: 5, left: "50%", transform: "translateX(-50%)" }}
        />
      )}
    </div>
  );
}

function DockSeparator() {
  return <div data-divider className="w-px h-10 bg-white/30 mx-1 self-center" />;
}

// The same artwork is mounted in the Dock, Launchpad and Mission Control.
// Local paint IDs keep the gradients independent when multiple copies are open.
const finishes = {
  projects: ["#9068ff","#33229a"],
  photos: ["#fff","#cedaff"],
  maps: ["#69efbb","#249ddc"],
  weather: ["#0857e3","#69d7ff"],
  freeform: ["#fff","#bdddfc"],
  arcade: ["#ed489f","#4a1ba3"],
  finder: ["#63e6ff", "#0470f7"],
  safari: ["#fff", "#b4d5ff"],
  notes: ["#fffef3", "#ebe9dc"],
  textedit: ["#b3eaff", "#3c7ae2"],
  terminal: ["#475368", "#080d1c"],
  calculator: ["#576478", "#11131c"],
  calendar: ["#fff", "#e9eefa"],
  clock: ["#454d60", "#050715"],
  settings: ["#eef2f8", "#7b8ca7"],
  preview: ["#68dafa", "#174dca"],
  vscode: ["#1554ae", "#081632"],
  word: ["#48c6ff", "#133698"],
  music: ["#5af995", "#00ad4e"],
  game2048: ["#ffe28c", "#f47923"],
  minesweeper: ["#95a9bd", "#28364c"],
  snake: ["#0d9874", "#01273a"],
  tetris: ["#433597", "#0d1031"],
};

function LiveDate() {
  const { lang } = useSystem();
  const [date, setDate] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setDate(new Date());
    tick();
    const timer = setInterval(tick, 30000);
    return () => clearInterval(timer);
  }, []);
  return (
    <>
      <path d="M0 0H100V32H0Z" fill="#f33646" />
      <text x="50" y="24" fontSize="20" fill="white" fontWeight="700">
        {date?.toLocaleDateString(lang === "zh" ? "zh-CN" : "en-US", { weekday: "short" }).toUpperCase()}
      </text>
      <text x="50" y="86" fontSize="61" fontWeight="500" letterSpacing="-3" fill="#171724">
        {date?.getDate()}
      </text>
    </>
  );
}

function Hands() {
  const [date, setDate] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setDate(new Date());
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);
  const minutes = date?.getMinutes() ?? 10;
  return (
    <g stroke="#14152b" strokeLinecap="round">
      <path
        d="M50 50V30"
        strokeWidth="5"
        transform={`rotate(${(date?.getHours() ?? 10) * 30 + minutes / 2} 50 50)`}
      />
      <path d="M50 50V20" strokeWidth="3.5" transform={`rotate(${minutes * 6} 50 50)`} />
      <path
        d="M50 57V14"
        stroke="#ff5726"
        strokeWidth="1.8"
        transform={`rotate(${(date?.getSeconds() ?? 0) * 6} 50 50)`}
      />
      <circle cx="50" cy="50" r="3" fill="#ff6334" stroke="none" />
    </g>
  );
}

function GlassApp({ app }: { app: keyof typeof finishes }) {
  const id = useId();
  const [top, bottom] = finishes[app];
  const paint = (key: string) => `url(#${id}-${key})`;
  const silver = paint("silver");
  const blue = paint("blue");
  const ticks = (count: number, y: number) =>
    Array.from({ length: count }, (_, i) => (
      <path
        key={i}
        d={`M50 ${y}v${i % 5 ? 3 : 7}`}
        strokeWidth={i % 5 ? 1 : 2.2}
        transform={`rotate(${(i * 360) / count} 50 50)`}
      />
    ));
  const paper = (
    <rect x="18" y="12" width="62" height="76" rx="7" fill="white" stroke="#cedbef" strokeWidth="2" />
  );
  function artwork() {
    switch (app) {
      case "finder":
        return (
          <>
            <path d="M57 0Q39 29 38 56H55Q51 82 65 100H100V0Z" fill={silver} />
            <path
              d="M24 27V38M72 27V38M17 61Q46 87 83 59"
              fill="none"
              stroke="#092547"
              strokeWidth="5"
              strokeLinecap="round"
            />
          </>
        );
      case "safari":
        return (
          <>
            <circle cx="50" cy="50" r="44" fill={blue} stroke="white" strokeWidth="2" />
            <g stroke="white">{ticks(60, 9)}</g>
            <g transform="rotate(39 50 50)">
              <path d="M50 5L61 50H39Z" fill="#ff394b" />
              <path d="M50 95L61 50H39Z" fill="white" />
              <path d="M50 5L61 50L50 95Z" fill="#240326" opacity=".19" />
            </g>
          </>
        );
      case "notes":
        return (
          <>
            <path d="M0 0H100V31H0Z" fill="#ffbf0c" />
            <path d="M0 33H100" stroke="white" strokeWidth="3" strokeDasharray="5 2" />
            <path d="M0 48H100M0 64H100M0 80H100" stroke="#b5b4b0" strokeWidth="1.8" />
            <path d="M18 36V100" stroke="#e99483" opacity=".54" />
          </>
        );
      case "textedit":
        return (
          <>
            <g transform="rotate(-8 50 50)">
              {paper}
              <path d="M27 29H70M27 40H70M27 51H62M27 62H50" stroke="#7487a8" strokeWidth="3" />
            </g>
            <g transform="rotate(36 67 53)">
              <rect
                x="59"
                y="10"
                width="16"
                height="65"
                rx="5"
                fill={silver}
                stroke="#415573"
                strokeWidth="1.5"
              />
              <path d="M60 33H74V73H60Z" fill="#273454" />
              <path d="M59 73H75L67 92Z" fill="#19263c" />
              <path d="M63 16V69" stroke="white" opacity=".6" strokeWidth="2" />
            </g>
          </>
        );
      case "terminal":
        return (
          <>
            <rect
              x="9"
              y="11"
              width="82"
              height="78"
              rx="15"
              fill="#080d1a"
              stroke="#788699"
              strokeWidth="2"
            />
            <path
              d="M22 31L42 49L22 67"
              stroke="#fff"
              strokeWidth="7"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <path d="M49 69H76" stroke="#61ffcf" strokeWidth="6" strokeLinecap="round" />
          </>
        );
      case "calculator":
        return (
          <>
            <rect x="12" y="11" width="76" height="20" rx="8" fill="#131825" />
            <text x="75" y="27" fill="white" fontSize="17">
              0
            </text>
            {Array.from("−×÷12+34=").map((v, i) => {
              const x = 24 + (i % 3) * 26,
                y = 44 + Math.floor(i / 3) * 21;
              return (
                <g key={v}>
                  <rect
                    x={x - 11}
                    y={y - 9}
                    width="22"
                    height="18"
                    rx="8"
                    fill={i % 3 === 2 ? "#ff9213" : "#626b7a"}
                    stroke="#ffffff48"
                  />
                  <text x={x} y={y + 5} fill="white" fontSize="16" fontWeight="600">
                    {v}
                  </text>
                </g>
              );
            })}
          </>
        );
      case "calendar":
        return <LiveDate />;
      case "clock":
        return (
          <>
            <circle cx="50" cy="50" r="44" fill="#fafcff" stroke={silver} strokeWidth="3" />
            <g stroke="#192334">{ticks(60, 10)}</g>
            <Hands />
          </>
        );
      case "settings":
        return (
          <>
            <circle cx="50" cy="50" r="43" fill="#303b50" stroke={silver} strokeWidth="3" />
            <g stroke="#8996a7">{ticks(60, 10)}</g>
            {Array.from({ length: 12 }, (_, i) => (
              <rect
                key={i}
                x="45"
                y="14"
                width="10"
                height="18"
                rx="2"
                fill={silver}
                transform={`rotate(${i * 30} 50 50)`}
              />
            ))}
            <circle cx="50" cy="50" r="24" fill="none" stroke={silver} strokeWidth="12" />
            <circle cx="50" cy="50" r="12" fill={silver} />
            <circle cx="50" cy="50" r="7" fill="#455268" />
          </>
        );
      case "preview":
        return (
          <>
            <g transform="rotate(9 50 50)">{paper}</g>
            <g transform="rotate(-9 50 50)">
              {paper}
              <path d="M22 17H76V77H22Z" fill={blue} />
              <circle cx="37" cy="32" r="8" fill="#ffe19a" />
              <path d="M22 65L40 43L52 56L63 38L76 61V77H22Z" fill="#224992" />
            </g>
            <path d="M69 68L87 86" stroke="#192c4b" strokeWidth="10" strokeLinecap="round" />
            <circle cx="57" cy="55" r="20" fill="#b4f3ff70" stroke={silver} strokeWidth="6" />
          </>
        );
      case "vscode":
        return (
          <>
            <path d="M10 32L21 24L88 74L68 90Z" fill="#127cee" />
            <path d="M10 68L21 76L88 26L68 10Z" fill="#4edfff" />
            <path d="M68 10L89 20V80L68 90Z" fill={blue} />
            <path d="M68 11V89" stroke="#a9eaff" strokeWidth="1.5" />
          </>
        );
      case "word":
        return (
          <>
            <rect x="32" y="12" width="54" height="76" rx="7" fill="#d6f1ff" />
            <path
              d="M42 26H77M42 36H77M42 46H77M42 56H77M42 66H77M42 76H77"
              stroke="#3183dd"
              strokeWidth="4"
            />
            <rect x="9" y="23" width="54" height="54" rx="9" fill="#1049b5" stroke="#ffffff77" />
            <text x="36" y="64" fontSize="38" fontWeight="800" fill="white">
              W
            </text>
          </>
        );
      case "music":
        return (
          <g stroke="#032618" strokeLinecap="round" fill="none">
            <path d="M17 34Q51 22 84 40" strokeWidth="10" />
            <path d="M20 51Q51 41 79 57" strokeWidth="8" />
            <path d="M24 68Q48 60 73 73" strokeWidth="7" />
          </g>
        );
      case "game2048":
        return (
          <>
            {["2", "4", "8", "16"].map((n, i) => (
              <g key={n} transform={`translate(${12 + (i % 2) * 39} ${12 + Math.floor(i / 2) * 39})`}>
                <rect
                  width="36"
                  height="36"
                  rx="8"
                  fill={["#fff5da", "#ffe4a0", "#ff993d", "#f35530"][i]}
                  stroke="#ffffffaa"
                />
                <text x="18" y="26" fontWeight="800" fontSize="23" fill={i < 2 ? "#a55a28" : "white"}>
                  {n}
                </text>
              </g>
            ))}
          </>
        );
      case "minesweeper":
        return (
          <>
            {Array.from({ length: 8 }, (_, i) => (
              <path
                key={i}
                d="M50 10V90"
                stroke="#111a2b"
                strokeWidth="7"
                strokeLinecap="round"
                transform={`rotate(${i * 22.5} 50 50)`}
              />
            ))}
            <circle cx="50" cy="50" r="30" fill="#101522" stroke={silver} strokeWidth="2" />
            <ellipse
              cx="39"
              cy="37"
              rx="10"
              ry="6"
              transform="rotate(-38 39 37)"
              fill="white"
              opacity=".75"
            />
            <circle cx="71" cy="25" r="7" fill="#ff4e45" />
          </>
        );
      case "snake":
        return (
          <>
            <path
              d="M24 78H63Q83 78 83 62Q83 48 64 48H35Q17 48 17 33Q17 20 33 20H51"
              fill="none"
              stroke="#68ffb6"
              strokeWidth="14"
              strokeLinecap="round"
            />
            <rect x="40" y="10" width="27" height="21" rx="10" fill="#a2ffb0" />
            <circle cx="59" cy="17" r="3" fill="#08323a" />
            <circle cx="81" cy="20" r="7" fill="#ff595e" />
          </>
        );
      case "projects": return <g stroke="white" strokeWidth="6" strokeLinejoin="round" fill="none"><path d="M15 38 50 16 85 38 50 58Z" fill="#d3ccff99"/><path d="M15 51 50 72 85 51M15 64 50 85 85 64"/></g>;
      case "photos": return <>{["#ef5555","#ff9944","#ffc333","#7ec352","#28bcca","#347dfa","#8a58d3","#ee5098"].map((c,i)=><ellipse key={c} cx="50" cy="30" rx="12" ry="21" fill={c} opacity=".84" transform={"rotate("+45*i+" 50 50)"}/>)}</>;
      case "maps": return <><path d="M0 26 100 79M37 0 64 100" stroke="white" strokeWidth="13"/><circle cx="50" cy="50" r="31" fill="#1369d2" stroke="white" strokeWidth="4"/><path d="M50 26 69 69 50 60 31 69Z" fill="#fff"/></>;
      case "weather": return <><circle cx="66" cy="34" r="19" fill="#ffdd57"/><path d="M26 76a15 15 0 0 1-2-30 22 22 0 0 1 43 4 14 14 0 1 1 4 26Z" fill="white"/></>;
      case "freeform": return <path d="M17 67Q25 10 47 29T38 72Q65 35 70 58T87 52" stroke="#007aea" fill="none" strokeLinecap="round" strokeWidth="9"/>;
      case "arcade": return <><path d="M19 40Q22 27 37 30H63Q78 27 81 40L90 67Q88 86 69 71L60 62H40L30 71Q11 86 10 67Z" fill="white"/><path d="M25 47h18M34 38v18" stroke="#6631b6" strokeWidth="6"/><circle cx="62" cy="51" r="5" fill="#219bfa"/><circle cx="74" cy="42" r="5" fill="#ff437e"/></>;
      case "tetris":
        return (
          <>
            {["..p.", "..pp", "b.p.", "b.yy", "bbyy"].map((row, y) =>
              Array.from(row).map((cell, x) =>
                cell === "." ? null : (
                  <g key={y * 4 + x} transform={`translate(${18 + x * 16} ${10 + y * 16})`}>
                    <rect
                      width="15"
                      height="15"
                      rx="3"
                      fill={cell === "p" ? "#fa67cb" : cell === "b" ? "#24dfff" : "#ffbd35"}
                    />
                    <path d="M2 12V2H13" stroke="white" fill="none" opacity=".6" strokeWidth="2" />
                  </g>
                ),
              ),
            )}
          </>
        );
    }
  }
  return (
    <svg
      data-glass-app={app}
      aria-hidden="true"
      viewBox="0 0 100 100"
      width="100%"
      height="100%"
      textAnchor="middle"
    >
      <defs>
        <linearGradient id={id + "-base"} x2=".22" y2="1">
          <stop stopColor={top} />
          <stop offset="1" stopColor={bottom} />
        </linearGradient>
        <linearGradient id={id + "-silver"} x2=".8" y2="1">
          <stop stopColor="white" />
          <stop offset=".43" stopColor="#e0edfd" />
          <stop offset=".7" stopColor="#96abc8" />
          <stop offset="1" stopColor="#fff" />
        </linearGradient>
        <linearGradient id={id + "-blue"} x2=".35" y2="1">
          <stop stopColor="#63f6ff" />
          <stop offset=".57" stopColor="#0592ff" />
          <stop offset="1" stopColor="#0538b4" />
        </linearGradient>
        <linearGradient id={id + "-glass"} x2=".28" y2="1">
          <stop stopColor="white" stopOpacity=".6" />
          <stop offset=".2" stopColor="white" stopOpacity=".15" />
          <stop offset=".54" stopColor="white" stopOpacity="0" />
          <stop offset=".88" stopColor="#090947" stopOpacity=".13" />
          <stop offset="1" stopColor="white" stopOpacity=".22" />
        </linearGradient>
        <clipPath id={id + "-mask"}>
          <rect x="1" y="1" width="98" height="98" rx="24" />
        </clipPath>
      </defs>
      <g clipPath={paint("mask")}>
        <rect width="100" height="100" fill={paint("base")} />
        {artwork()}
        <rect width="100" height="100" fill={paint("glass")} />
        <path d="M0 0H100V12Q73 48 0 37Z" fill="white" opacity=".075" />
      </g>
      <rect
        x="2"
        y="2"
        width="96"
        height="96"
        rx="23"
        fill="none"
        stroke={silver}
        strokeOpacity=".57"
        strokeWidth="2"
      />
    </svg>
  );
}

function LaunchpadIconDock() {
  // 4×4 grid of small rounded squares on a translucent silver background —
  // mirrors macOS's Launchpad icon (rocket-on-grid in older versions, plain
  // grid in modern). Keeping it grid-only sidesteps needing color art that
  // doesn't fit the system-tinted glass icons elsewhere.
  return (
    <svg width="100%" height="100%" viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="lp-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9ca3b0" stopOpacity="0.95" />
          <stop offset="1" stopColor="#5e6573" stopOpacity="0.95" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="40" height="40" rx="9" fill="url(#lp-bg)" />
      {[0, 1, 2, 3].flatMap((row) =>
        [0, 1, 2, 3].map((col) => (
          <rect
            key={`${row}-${col}`}
            x={6 + col * 7.5}
            y={6 + row * 7.5}
            width="5"
            height="5"
            rx="1.2"
            fill="rgba(255,255,255,0.88)"
          />
        )),
      )}
    </svg>
  );
}

// --- Dock item definitions ---
export interface DockAppItem {
  nameKey: string;
  icon?: string;
  svgIcon?: React.ReactNode;
  appId: string;
}

// Exported so Launchpad can render the same set of apps without duplicating
// icon definitions. Read-only consumer contract.
export const dockAppItems: DockAppItem[] = [
  { nameKey: "dock.finder",     svgIcon: <GlassApp app="finder" />, appId: "finder" },
  { nameKey: "dock.safari",     svgIcon: <GlassApp app="safari" />, appId: "safari" },
  { nameKey: "dock.notes",      svgIcon: <GlassApp app="notes" />, appId: "notes" },
  { nameKey: "dock.textedit",   svgIcon: <GlassApp app="textedit" />, appId: "textedit" },
  { nameKey: "dock.terminal",   svgIcon: <GlassApp app="terminal" />, appId: "terminal" },
  { nameKey: "dock.calculator", svgIcon: <GlassApp app="calculator" />, appId: "calculator" },
  { nameKey: "dock.calendar",   svgIcon: <GlassApp app="calendar" />, appId: "calendar" },
  { nameKey: "dock.clock",      svgIcon: <GlassApp app="clock" />, appId: "clock" },
  { nameKey: "dock.settings",   svgIcon: <GlassApp app="settings" />, appId: "settings" },
  { nameKey: "dock.preview",    svgIcon: <GlassApp app="preview" />, appId: "preview" },
  { nameKey: "dock.vscode",     svgIcon: <GlassApp app="vscode" />, appId: "vscode" },
  { nameKey: "dock.word",       svgIcon: <GlassApp app="word" />, appId: "word" },
  { nameKey: "dock.music",      svgIcon: <GlassApp app="music" />, appId: "music" },
  { nameKey: "dock.game2048",   svgIcon: <GlassApp app="game2048" />, appId: "game2048" },
  { nameKey: "dock.minesweeper", svgIcon: <GlassApp app="minesweeper" />, appId: "minesweeper" },
  { nameKey: "dock.snake",      svgIcon: <GlassApp app="snake" />, appId: "snake" },
  { nameKey: "dock.projects", svgIcon: <GlassApp app="projects" />, appId:"projects" },
  { nameKey: "dock.photos", svgIcon: <GlassApp app="photos" />, appId:"photos" },
  { nameKey: "dock.maps", svgIcon: <GlassApp app="maps" />, appId:"maps" },
  { nameKey: "dock.weather", svgIcon: <GlassApp app="weather" />, appId:"weather" },
  { nameKey: "dock.freeform", svgIcon: <GlassApp app="freeform" />, appId:"freeform" },
  { nameKey: "dock.arcade", svgIcon: <GlassApp app="arcade" />, appId:"arcade" },
  { nameKey: "dock.tetris",     svgIcon: <GlassApp app="tetris" />, appId: "tetris" },
];

const defaultPins = ["finder","safari","projects","photos","notes","vscode","music"];
const pinKey = "k4rto.dock.pins.v1";

function normalizePins(saved: unknown): string[] {
  if (!Array.isArray(saved)) return defaultPins;
  const valid = saved.filter(id => dockAppItems.some(item => item.appId === id));
  return [...new Set(["finder", ...valid, "music"])];
}

function movePin(pins: string[], from: string, to: string) {
  if (from === "finder" || to === "finder" || !pins.includes(from) || !pins.includes(to)) return pins;
  const next = pins.filter(id => id !== from);
  next.splice(pins.indexOf(to),0,from);
  return next;
}

const folderItemDefs = [
  { nameKey: "dock.downloads", icon: "downloads.webp" },
  { nameKey: "dock.trash",     icon: "trash.webp" },
] as const;

const BASE_SIZE = 43;
const MAX_SIZE = 65;
const MAG_RANGE = 160;

interface CtxMenuState { x: number; y: number; items: CtxMenuItem[] }

export function Dock({
  onLaunchApp,
  onShowLaunchpad,
  onShowMissionControl,
}: {
  // Widened to accept meta — trash click passes initialPath so the new Finder
  // window opens directly at .Trash rather than the Downloads default.
  onLaunchApp?: (appId: string, meta?: Record<string, string>) => string | null;
  /** Open the full-screen Launchpad overlay. The Launchpad isn't a real app
   *  (no window / process), it's a system surface, so it lives outside the
   *  appId launch flow. */
  onShowLaunchpad?: () => void;
  /** Open the Mission Control window-tile overlay. macOS intercepts F3
   *  system-side, so a clickable Dock entry is the reliable trigger. */
  onShowMissionControl?: () => void;
}) {
  const { prefs, lang } = useSystem();
  const zh = lang === "zh";
  const [pins, setPins] = useState(() => {
    try { return normalizePins(JSON.parse(localStorage.getItem(pinKey) || "null")); }
    catch { return defaultPins; }
  });
  const savePins = useCallback((next: string[]) => {
    setPins(next);
    try { localStorage.setItem(pinKey, JSON.stringify(next)); } catch { /* session only */ }
  }, []);
  const [dragging,setDragging] = useState<string | null>(null);
  const { getProcessesByAppId, kill } = useProcesses();
  const { state: wmState, dispatch: wmDispatch, focusWindow } = useWindowManager();
  const fs = useFileSystemOptional();
  const t = useT();
  const [ctxMenu, setCtxMenu] = useState<CtxMenuState | null>(null);

  // Trash full/empty drives a corner badge on the trash icon. Re-derived from
  // fs state, so any moveToTrash / emptyTrash anywhere in the app updates the
  // dock indicator without a manual subscription.
  const trashEntryCount = fs ? fs.readDir(TRASH_DIR).length : 0;

  const minimizedWindows = Array.from(wmState.windows.values()).filter(
    (w) => w.status === "minimized"
  );

  const getDockItemDef = (appId: string) => dockAppItems.find((item) => item.appId === appId);

  const [scrolling, setScrolling] = useState(false);

  const openContextMenu = useCallback(
    (appId: string, x: number, y: number) => {
      const procs = getProcessesByAppId(appId).filter(p => wmState.windows.has(p.windowId));
      const isRunning = procs.length > 0;
      const windowsForApp = Array.from(wmState.windows.values()).filter(
        (w) => w.appId === appId
      );
      const items: CtxMenuItem[] = [
        {
          label: t(getApp(appId)?.singleInstance ? "menu.file.open" : "dock.ctx.newWindow"),
          disabled: !onLaunchApp,
          action: () => {
            if (getApp(appId)?.singleInstance && windowsForApp[0]?.status==="minimized")
              wmDispatch({type:"RESTORE_WINDOW",id:windowsForApp[0].id});
            onLaunchApp?.(appId);
          },
        },
        { separator: true },
        {
          label: t("dock.ctx.showAllWindows"),
          disabled: windowsForApp.length === 0,
          action: () => {
            windowsForApp.forEach((w) => {
              if (w.status === "minimized") wmDispatch({ type: "RESTORE_WINDOW", id: w.id });
            });
            const top = windowsForApp[windowsForApp.length - 1];
            if (top) focusWindow(top.id);
          },
        },
        {
          label: t("dock.ctx.hide"),
          disabled: !windowsForApp.some(w => w.status !== "minimized"),
          action: () => {
            windowsForApp.forEach((w) => {
              if (w.status !== "minimized") wmDispatch({ type: "MINIMIZE_WINDOW", id: w.id });
            });
          },
        },
        { separator: true },
        {
          label: t("dock.ctx.forceQuit"),
          disabled: !isRunning,
          action: () => procs.forEach((p) => kill(p.id)),
        },
      ];
      if (appId !== "finder" && appId !== "music") {
        const pinned = pins.includes(appId);
        items.splice(1,0,{
          label: pinned ? (zh ? "从 Dock 移除" : "Remove from Dock") : (zh ? "在 Dock 中保留" : "Keep in Dock"),
          action: () => savePins(pinned ? pins.filter(id => id !== appId) : [...pins, appId]),
        });
      }
      if(windowsForApp.length) items.splice(1,0,{
        label:t("menubar.window"),children:windowsForApp.map(w=>({
          label:w.title, action:()=>{
            if(w.status==="minimized")wmDispatch({type:"RESTORE_WINDOW",id:w.id});
            focusWindow(w.id);
          }
        }))
      });
      setCtxMenu({ x, y, items });
    },
    [getProcessesByAppId, kill, onLaunchApp, t, wmState, wmDispatch, focusWindow, pins, savePins, zh]
  );

  const running = Array.from(new Set(Array.from(wmState.windows.values(), w => w.appId)));
  const visible = [...pins, ...running.filter(id => !pins.includes(id))]
    .map(getDockItemDef).filter((item): item is DockAppItem => !!item);
  const totalPermanentItems = visible.length + Number(!!onShowLaunchpad) + folderItemDefs.length;
  const layout = visible.map(item => item.appId).join(",") + ":" + pins.length + ":" + minimizedWindows.length;
  const dockRef = useDockMagnification(prefs.magnify && !dragging, prefs.reduceMotion, scrolling, layout);
  // Reserve gaps, separators, side gutters and the area under the cosine bump.
  const requiredWidth = (totalPermanentItems + minimizedWindows.length) * (BASE_SIZE + 4)
    + 116 + Math.ceil(4 * MAG_RANGE / (Math.PI * BASE_SIZE)) * (MAX_SIZE - BASE_SIZE);
  useEffect(() => {
    const media = window.matchMedia(`(max-width: ${requiredWidth}px)`);
    const sync = () => {
      setScrolling(media.matches);
    };
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [requiredWidth]);

  return (
    <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-[9998]">
      <div ref={dockRef} className="desktop-dock relative">
        <div aria-hidden className="dock-glass glass-surface glass-radius-panel" />
        <div
          onWheel={e=>{if(scrolling && Math.abs(e.deltaY)>Math.abs(e.deltaX))e.currentTarget.scrollLeft+=e.deltaY;}}
          data-scroll={scrolling || undefined}
          className="dock-strip relative flex items-end gap-1"
          style={{paddingInline:26}}
        >
        {visible.map((item, index) => {
          const procs = getProcessesByAppId(item.appId).filter(p => wmState.windows.has(p.windowId));
          const windowsForApp = Array.from(wmState.windows.values()).filter(
            (w) => w.appId === item.appId
          );
          const allMinimized =
            windowsForApp.length > 0 && windowsForApp.every((w) => w.status === "minimized");
          return (
            <Fragment key={item.appId}>
            {index === pins.length && <DockSeparator />}
            <DockItem
              reorder={index > 0 && index < pins.length ? {
                draggable: true,
                onDragStart: e => {
                  e.dataTransfer.setData("application/x-k4rto-pin",item.appId);
                  e.dataTransfer.effectAllowed = "move";
                  setDragging(item.appId);
                },
                onDragOver: e => { if (dragging) e.preventDefault(); },
                onDrop: e => {
                  if (!dragging) return;
                  e.preventDefault();
                  savePins(movePin(pins,dragging,item.appId));
                  setDragging(null);
                },
                onDragEnd: () => setDragging(null),
              } : undefined}
              warm={item.appId === "music" ? warmMusic : undefined}
              name={item.appId === "music" ? "Spotify" : t(item.nameKey)}
              icon={item.icon}
              svgIcon={item.svgIcon}
              isRunning={procs.length > 0}
              onClick={() => {
                if (procs.length > 0) {
                  if (allMinimized) {
                    wmDispatch({ type: "RESTORE_WINDOW", id: windowsForApp[0].id });
                    focusWindow(windowsForApp[0].id);
                  } else {
                    const top = wmState.windowOrder.findLast(id => windowsForApp.some(w => w.id === id && w.status !== "minimized"));
                    if (top) focusWindow(top);
                  }
                } else {
                  onLaunchApp?.(item.appId);
                }
              }}
              onContextMenu={(x, y) => openContextMenu(item.appId, x, y)}
              baseSize={BASE_SIZE}
            />
            {index === 0 && onShowLaunchpad && (
              <DockItem
                name={t("dock.launchpad")}
                svgIcon={<LaunchpadIconDock />}
                onClick={onShowLaunchpad}
                onContextMenu={(x,y) => setCtxMenu({x,y,items:[
                  {label:t("menu.file.open"),action:onShowLaunchpad},
                  ...(onShowMissionControl ? [{label:t("dock.missionControl"),action:onShowMissionControl}] : []),
                ]})}
                baseSize={BASE_SIZE}
              />
            )}
            </Fragment>
          );
        })}
        <DockSeparator />
        {folderItemDefs.map((item) => {
          if (item.nameKey === "dock.trash") {
            const hasItems = trashEntryCount > 0;
            return (
              <div key={item.nameKey} style={{ position: "relative" }}>
                <DockItem
                  name={`${t(item.nameKey)}${hasItems ? ` (${trashEntryCount})` : ""}`}
                  icon={item.icon}
                  onContextMenu={(x,y) => setCtxMenu({x,y,items:[{label:t("menu.file.open"),action:()=>onLaunchApp?.("finder",{initialPath:TRASH_DIR})}]})}
                  onClick={() => {
                    // Match macOS: clicking Trash in the dock with an existing
                    // Finder window pointed at .Trash focuses that window
                    // rather than spawning a fresh one. We look for any Finder
                    // already at TRASH_DIR (or its subdirs), focus the
                    // top-most one, and only launch a new Finder if none found.
                    const existing = Array.from(wmState.windows.values()).filter(
                      (w) =>
                        w.appId === "finder" &&
                        typeof w.meta?.initialPath === "string" &&
                        (w.meta.initialPath === TRASH_DIR ||
                          w.meta.initialPath.startsWith(`${TRASH_DIR}/`)),
                    );
                    if (existing.length > 0) {
                      const top = existing[existing.length - 1];
                      if (top.status === "minimized") {
                        wmDispatch({ type: "RESTORE_WINDOW", id: top.id });
                      }
                      focusWindow(top.id);
                      return;
                    }
                    onLaunchApp?.("finder", { initialPath: TRASH_DIR });
                  }}
                  baseSize={BASE_SIZE}
                />
                {hasItems && (
                  // Red dot badge in the upper-right corner — same affordance
                  // macOS uses on a full trash. Positioned absolutely so it
                  // rides along during dock magnification scaling.
                  <span
                    aria-hidden
                    style={{
                      position: "absolute",
                      top: 2,
                      right: 4,
                      transform: "translate(calc(var(--lift, 0px) * .42), calc(var(--lift, 0px) * -.92))",
                      transition: "transform 115ms ease-out",
                      width: 10,
                      height: 10,
                      borderRadius: "50%",
                      background: "#ff3b30",
                      border: "1.5px solid rgba(28,28,30,0.85)",
                      pointerEvents: "none",
                      boxShadow: "0 1px 4px rgba(0,0,0,0.4)",
                    }}
                  />
                )}
              </div>
            );
          }
          // Downloads — same focus-existing-or-launch policy as Trash so
          // repeated clicks don't spawn duplicate Finder windows.
          return (
            <DockItem
              key={item.nameKey}
              name={t(item.nameKey)}
              icon={item.icon}
              onContextMenu={(x,y) => setCtxMenu({x,y,items:[{label:t("menu.file.open"),action:()=>onLaunchApp?.("finder",{initialPath:"/Users/guest/Downloads"})}]})}
              onClick={() => {
                const existing = Array.from(wmState.windows.values()).filter(
                  (w) =>
                    w.appId === "finder" &&
                    typeof w.meta?.initialPath === "string" &&
                    (w.meta.initialPath === DOWNLOADS_DIR ||
                      w.meta.initialPath.startsWith(`${DOWNLOADS_DIR}/`)),
                );
                if (existing.length > 0) {
                  const top = existing[existing.length - 1];
                  if (top.status === "minimized") {
                    wmDispatch({ type: "RESTORE_WINDOW", id: top.id });
                  }
                  focusWindow(top.id);
                  return;
                }
                onLaunchApp?.("finder", { initialPath: DOWNLOADS_DIR });
              }}
              baseSize={BASE_SIZE}
            />
          );
        })}
        {minimizedWindows.length > 0 && (
          <>
            <DockSeparator />
            {minimizedWindows.map((win) => {
              const def = getDockItemDef(win.appId);
              return (
                <DockItem
                  key={win.id}
                  name={win.title}
                  icon={def?.icon}
                  svgIcon={def?.svgIcon}
                  isRunning
                  onClick={() => {
                    wmDispatch({ type: "RESTORE_WINDOW", id: win.id });
                    focusWindow(win.id);
                  }}
                  baseSize={BASE_SIZE}
                />
              );
            })}
          </>
        )}
        </div>
      </div>
      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          items={ctxMenu.items}
          onClose={() => setCtxMenu(null)}
        />
      )}
    </div>
  );
}
