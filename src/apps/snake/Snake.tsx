"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useWindowManager } from "@/contexts/WindowManagerContext";
import type { AppComponentProps } from "@/apps/registry";
import { DirectionPad, GamePanel } from "@/components/shared/GamePanel";
import { skins, useProgress } from "@/apps/arcade/progress";
import { useSystem, useT } from "@/contexts/SystemContext";

/**
 * Snake — classic grid-based snake game.
 *
 * 20×20 board. Arrow keys / WASD turn the snake. Eat the food, grow by one
 * segment, score +1. Hit a wall or yourself → game over. Space toggles pause.
 *
 * Implementation notes:
 *  - Game loop is a single `setInterval` that ticks every TICK_MS. Direction
 *    input is buffered into `pendingDirRef` so a fast double-key (e.g. right
 *    then immediately down to cut a corner) doesn't get dropped between ticks.
 *  - The snake is stored as an array of {x,y} segments, head at index 0.
 *  - Food placement re-rolls until it finds a cell not occupied by the snake.
 *    With a 20×20 board and at most ~400 segments, in the worst case (snake
 *    fills board) the loop would spin — we cap with a fallback that scans the
 *    full board for the first empty cell.
 *  - 180° turns (right→left etc.) are silently ignored because they would
 *    instantly self-collide.
 */

type Point = { x: number; y: number };
type Direction = "up" | "down" | "left" | "right";
type Status = "ready" | "won" | "playing" | "paused" | "over";

const GRID = 20;          // 20×20 cells
const TICK_MS = 110;      // game speed — lower is faster
const STORAGE_KEY = "snake_best_v1";

function opposite(a: Direction, b: Direction): boolean {
  return (a === "up" && b === "down") || (a === "down" && b === "up")
      || (a === "left" && b === "right") || (a === "right" && b === "left");
}

function startSnake(): Point[] {
  // Three-segment snake horizontally centered, heading right.
  const cy = Math.floor(GRID / 2);
  return [
    { x: 6, y: cy },
    { x: 5, y: cy },
    { x: 4, y: cy },
  ];
}

function randomFreeCell(snake: Point[]): Point {
  const occupied = new Set(snake.map((s) => `${s.x},${s.y}`));
  // Try up to GRID * GRID random picks first — usually finds a cell instantly.
  for (let i = 0; i < GRID * GRID; i++) {
    const x = Math.floor(Math.random() * GRID);
    const y = Math.floor(Math.random() * GRID);
    if (!occupied.has(`${x},${y}`)) return { x, y };
  }
  // Fallback scan for the (effectively-full) snake case so we never loop forever.
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      if (!occupied.has(`${x},${y}`)) return { x, y };
    }
  }
  // Board is 100% covered (player has perfected the game). Return head pos.
  return snake[0];
}

function rocks(stage: number): Point[] {
  if (!stage) return [];
  const cells: Point[] = [];
  for (let i = 0; i < Math.min(stage + 2, 9); i++) {
    cells.push({x: 3 + i, y: 5}, {x: 16 - i, y: 14});
    if (stage > 1 && i < 6) cells.push({x: 14, y: 3 + i}, {x: 5, y: 16 - i});
  }
  if (stage >= 3) cells.push({x: 11, y: 8}, {x: 11, y: 9}, {x: 11, y: 10});
  for (let i = 0; i < stage - 5; i++) cells.push({x: 2, y: 8 + i}, {x: 17, y: 11 - i});
  return cells;
}

function loadBest(): number {
  if (typeof window === "undefined") return 0;
  try {
    return parseInt(localStorage.getItem(STORAGE_KEY) || "0", 10) || 0;
  } catch { return 0; }
}

export default function Snake(_props: AppComponentProps) {
  const t = useT();
  const { state } = useWindowManager();
  const active = state.windowOrder.findLast(id => state.windows.get(id)?.status !== "minimized") === _props.windowId;
  const [snake, setSnake] = useState<Point[]>(() => startSnake());
  const [food, setFood] = useState<Point>(() => randomFreeCell(startSnake()));
  const [direction, setDirection] = useState<Direction>("right");
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(loadBest);
  const [status, setStatus] = useState<Status>("ready");
  const zh = useSystem().lang === "zh";
  const [stage, setStage] = useState(0);
  const target = stage * 3;
  const accent = skins[useProgress().skin];
  const golden = stage > 0 && score % 4 === 2;
  const stones = rocks(stage);
  const [wrap, setWrap] = useState(false);
  const touch = useRef<Point | null>(null);
  useEffect(() => {
    const pause = () => setStatus(s => s === "playing" ? "paused" : s);
    if (!active) pause();
    window.addEventListener("blur", pause);
    return () => window.removeEventListener("blur", pause);
  }, [active]);

  // Latest committed direction — the tick uses this to advance the head.
  // Pending direction is what the user pressed since the last tick; the tick
  // adopts it iff it's not a 180° reversal of the current heading.
  const dirRef = useRef<Direction>(direction);
  useEffect(() => { dirRef.current = direction; }, [direction]);
  const pendingDirRef = useRef<Direction[]>([]);

  const snakeRef = useRef(snake);

  const newGame = useCallback((ready = false, next = stage) => {
    const s = startSnake();
    snakeRef.current = s;
    setSnake(s);
    setStage(next);
    if (next) setWrap(false);
    setFood(next ? { x: 8, y: 10 } : randomFreeCell(s));
    setDirection("right");
    dirRef.current = "right";
    pendingDirRef.current = [];
    setScore(0);
    setStatus(ready ? "ready" : "playing");
  }, [stage]);

  // Game tick — only runs while status === "playing". Pause / over freezes it.
  useEffect(() => {
    if (status !== "playing") {
      pendingDirRef.current = [];
      return;
    }
    const obstacles = rocks(stage);
    const id = setInterval(() => {
        const prev = snakeRef.current;
        // Apply pending direction if it's a legal turn.
        let nextDir = dirRef.current;
        const pending = pendingDirRef.current.shift();
        if (pending && !opposite(pending, dirRef.current)) {
          nextDir = pending;
          dirRef.current = pending;
          setDirection(pending);
        }

        const head = prev[0];
        const dx = nextDir === "left" ? -1 : nextDir === "right" ? 1 : 0;
        const dy = nextDir === "up" ? -1 : nextDir === "down" ? 1 : 0;
        const newHead: Point = { x: head.x + dx, y: head.y + dy };

        if (wrap) {
          newHead.x = (newHead.x + GRID) % GRID;
          newHead.y = (newHead.y + GRID) % GRID;
        }
        if (obstacles.some(p => p.x === newHead.x && p.y === newHead.y) || newHead.x < 0 || newHead.x >= GRID || newHead.y < 0 || newHead.y >= GRID) {
          setStatus("over");
          return;
        }
        // Self collision — check against everything except the tail tip (which
        // will move out of the way this tick) UNLESS we're growing this tick.
        const willGrow = newHead.x === food.x && newHead.y === food.y;
        const bodyToCheck = willGrow ? prev : prev.slice(0, prev.length - 1);
        if (bodyToCheck.some((seg) => seg.x === newHead.x && seg.y === newHead.y)) {
          setStatus("over");
          return;
        }

        const newSnake = [newHead, ...prev];
        if (!willGrow) newSnake.pop();
        else {
          const points = score + (golden ? 2 : 1);
          setScore(points);
          if (!stage && points > best) {
            setBest(points);
            try { localStorage.setItem(STORAGE_KEY, String(points)); } catch {}
          }
          if ((target && points >= target) || newSnake.length === GRID * GRID) setStatus("won");
          else setFood(randomFreeCell([...newSnake, ...obstacles]));
        }
        snakeRef.current = newSnake;
        setSnake(newSnake);
    }, stage ? 174 - stage * 7 : TICK_MS);
    return () => clearInterval(id);
  }, [status, wrap, stage, target, score, golden, best, food]);

  const turn = useCallback((dir: Direction) => {
    if (status !== "playing" && status !== "ready") return;
    const queue = pendingDirRef.current;
    const last = queue[queue.length - 1] ?? dirRef.current;
    if (queue.length < 2 && last !== dir && !opposite(last, dir)) queue.push(dir);
    setStatus(s => s === "ready" ? "playing" : s);
  }, [status]);

  // Keyboard input — buffer into pendingDirRef so fast double-presses don't
  // get dropped between ticks.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!active || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLElement && (e.target.isContentEditable ||
          e.target.matches("input, textarea, select") || (e.key === " " && e.target.closest("button")))) return;
      if (document.querySelector("[data-overlay],.menu-list,dialog[open]")) return;
      const k = e.key.toLowerCase();
      let dir: Direction | null = null;
      if (e.key === "ArrowUp" || k === "w") dir = "up";
      else if (e.key === "ArrowDown" || k === "s") dir = "down";
      else if (e.key === "ArrowLeft" || k === "a") dir = "left";
      else if (e.key === "ArrowRight" || k === "d") dir = "right";
      else if (k === " " || k === "p") {
        e.preventDefault();
        setStatus((cur) => cur === "playing" ? "paused" : cur === "paused" || cur === "ready" ? "playing" : cur);
        return;
      }
      if (dir) {
        e.preventDefault();
        turn(dir);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, turn]);

  const finished = status === "over" || status === "won";
  const angle = { right: 0, down: 90, left: 180, up: 270 }[direction];

  return (
    <div className="snake-arena">
      <GamePanel appId="snake" level={stage} onLevel={n => newGame(true, n)}
        goal={stage ? (zh ? "积分 " : "Points ") + score + " / " + target : (zh ? "自由探索" : "Free play")}
        result={status === "won" ? "won" : status === "over" ? "lost" : null} />
      <header>
        <strong>{t("snake.title")}</strong>
        <div>{t("snake.score")}<b>{score}</b></div>
        <div>{t("snake.best")}<b>{best}</b></div>
      </header>
      <section>
        {stage ? <span style={{marginRight:"auto", fontSize:12, color: golden ? "#ffcd45" : undefined}}>{zh ? "避开岩石 · 金果 +2" : "Dodge rocks · Gold +2"}</span> :
        <button disabled={status !== "ready" && !finished} aria-pressed={wrap}
          onClick={() => setWrap(!wrap)}>{t(wrap ? "snake.wrap" : "snake.classic")}</button>}
        {status === "playing" && <button data-game-control="pause" onClick={() => setStatus("paused")}>{t("game.pause")}</button>}
        {status !== "ready" && <button onClick={() => newGame(true)}>{t("snake.newGame")}</button>}
      </section>
      <div className="snake-stage">
      <div className="snake-field"
        onTouchCancel={()=>{touch.current=null;}}
        onTouchStart={e => { touch.current = e.touches.length !== 1 ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
        onTouchEnd={e => {
          if (!touch.current) return;
          const dx = e.changedTouches[0].clientX - touch.current.x;
          const dy = e.changedTouches[0].clientY - touch.current.y;
          touch.current = null;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 12) return;
          turn(Math.abs(dx) > Math.abs(dy) ? dx > 0 ? "right" : "left" : dy > 0 ? "down" : "up");
        }}>
        <svg viewBox="0 0 400 400" aria-hidden="true">
          <defs>
            <radialGradient id="jade-scale" cx="35%" cy="22%" r="80%">
              <stop stopColor="#fff"/><stop offset=".53" stopColor={accent}/><stop offset="1" stopColor="#087c74"/>
            </radialGradient>
          </defs>
          {stones.map(p => <g key={p.x + "-" + p.y} transform={`translate(${p.x*20} ${p.y*20})`}>
            <path d="M1 7L7 1H15L19 6V16L13 19H4L1 15Z" fill="#557381"/>
            <path d="M1 7L7 1H15L19 6L9 10Z" fill="#96bec6"/>
            <path d="M9 10L19 6V16L13 19Z" fill="#314955"/>
          </g>)}
          {snake.slice(1).map((p,i) => Math.abs(p.x-snake[i].x)+Math.abs(p.y-snake[i].y) === 1 &&
            <line key={i} x1={p.x*20+10} y1={p.y*20+10} x2={snake[i].x*20+10} y2={snake[i].y*20+10} stroke="#11a087" strokeWidth="15" />)}
          {snake.map(({ x, y }, i) => (
            <g key={i} transform={`translate(${x * 20 + 10} ${y * 20 + 10}) rotate(${i ? 0 : angle})`}>
              {i ? <circle r={i === snake.length-1 ? 7 : 9.5} fill="url(#jade-scale)"/> :
                <>
                  <rect x="-10" y="-10" width="20" height="20" rx="8" fill={accent}/>
                  <path d="M10 0h3l2 -2m-2 2 2 2" stroke="#ff858d" strokeWidth="1.5" fill="none"/>
                  <path d="M-7 0L-4 -4L0 0L-4 4Z" fill="#54bd66"/>
                  {[-5,5].map(y => <g key={y}><circle cx="4" cy={y} r="3.8" fill="white"/>
                    <circle cx="5" cy={y} r="2.6" fill="#092e34"/><circle cx="5" cy={y-1} r=".9" fill="white"/></g>)}
                </>}
            </g>
          ))}
          {status !== "won" && <g transform={`translate(${food.x * 20 + 10} ${food.y * 20 + 10})`}>
            <circle r="8" fill={golden ? "#ffcd45" : "#ff636e"} style={{ filter: "drop-shadow(0 0 7px #ff627699)" }} />
            {golden && <path d="M0 -5L2 -1L6 0L2 2L0 6L-2 2L-6 0L-2 -1Z" fill="#fff"/>}
            <circle cx="-3" cy="-3" r="2" fill="#ffd3bc" />
            <path d="M0 -6 Q0 -11 7 -10 Q6 -5 0 -6" fill="#aced74"/>
          </g>}
        </svg>
        {status !== "playing" && !(stage && finished) && <div className="snake-prompt">
          <strong>{t(finished ? status === "won" ? "snake.won" : "snake.gameOver" : status === "ready" ? "snake.goal" : "snake.paused")}</strong>
          {finished && <span>{t("snake.score")} · {score}</span>}
          <button data-game-control={finished ? undefined : status === "ready" ? "start" : "resume"} onClick={() => finished ? newGame() : setStatus("playing")}>
            {t(finished ? "snake.tryAgain" : status === "ready" ? "game.start" : "game.resume")}
          </button>
        </div>}
      </div>
      </div>
      <small>{t("snake.hint")}</small>
      <DirectionPad move={turn} disabled={finished || status === "paused"} />
    </div>
  );
}
