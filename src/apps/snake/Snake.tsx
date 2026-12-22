"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useWindowManager } from "@/contexts/WindowManagerContext";
import type { AppComponentProps } from "@/apps/registry";
import { useT } from "@/contexts/SystemContext";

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
  const pendingDirRef = useRef<Direction | null>(null);

  // Food position via ref so the tick effect doesn't restart every time food
  // moves — restarting the interval caused a perceptible 110ms hesitation
  // after eating, since the new interval would wait its full tick before
  // firing instead of preserving whatever was left of the current tick.
  const foodRef = useRef(food);
  useEffect(() => { foodRef.current = food; }, [food]);

  const newGame = useCallback((ready = false) => {
    const s = startSnake();
    setSnake(s);
    setFood(randomFreeCell(s));
    setDirection("right");
    pendingDirRef.current = null;
    setScore(0);
    setStatus(ready ? "ready" : "playing");
  }, []);

  // Game tick — only runs while status === "playing". Pause / over freezes it.
  useEffect(() => {
    if (status !== "playing") return;
    const id = setInterval(() => {
      setSnake((prev) => {
        // Apply pending direction if it's a legal turn.
        let nextDir = dirRef.current;
        const pending = pendingDirRef.current;
        if (pending && !opposite(pending, dirRef.current)) {
          nextDir = pending;
          dirRef.current = pending;
          setDirection(pending);
        }
        pendingDirRef.current = null;

        const head = prev[0];
        const dx = nextDir === "left" ? -1 : nextDir === "right" ? 1 : 0;
        const dy = nextDir === "up" ? -1 : nextDir === "down" ? 1 : 0;
        const newHead: Point = { x: head.x + dx, y: head.y + dy };

        if (wrap) {
          newHead.x = (newHead.x + GRID) % GRID;
          newHead.y = (newHead.y + GRID) % GRID;
        }
        if (newHead.x < 0 || newHead.x >= GRID || newHead.y < 0 || newHead.y >= GRID) {
          setStatus("over");
          return prev;
        }
        // Self collision — check against everything except the tail tip (which
        // will move out of the way this tick) UNLESS we're growing this tick.
        const currentFood = foodRef.current;
        const willGrow = newHead.x === currentFood.x && newHead.y === currentFood.y;
        const bodyToCheck = willGrow ? prev : prev.slice(0, prev.length - 1);
        if (bodyToCheck.some((seg) => seg.x === newHead.x && seg.y === newHead.y)) {
          setStatus("over");
          return prev;
        }

        const newSnake = [newHead, ...prev];
        if (!willGrow) newSnake.pop();
        else {
          setScore((s) => {
            const ns = s + 1;
            setBest((b) => {
              if (ns > b) {
                try { localStorage.setItem(STORAGE_KEY, String(ns)); } catch {}
                return ns;
              }
              return b;
            });
            return ns;
          });
          if (newSnake.length === GRID * GRID) setStatus("won");
          else setFood(randomFreeCell(newSnake));
        }
        return newSnake;
      });
    }, TICK_MS);
    return () => clearInterval(id);
    // Intentionally NOT depending on food — food changes go through foodRef
    // so the interval keeps its current cadence instead of being torn down
    // and restarted on every eat.
  }, [status, wrap]);

  const turn = useCallback((dir: Direction) => {
    pendingDirRef.current = dir;
    setStatus(s => s === "ready" ? "playing" : s);
  }, []);

  // Keyboard input — buffer into pendingDirRef so fast double-presses don't
  // get dropped between ticks.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!active || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLElement && (e.target.isContentEditable ||
          e.target.matches("input, textarea, select") || (e.key === " " && e.target.closest("button")))) return;
      if (document.querySelector(".login-layer, .search-panel")) return;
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
      <header>
        <strong>{t("snake.title")}</strong>
        <div>{t("snake.score")}<b>{score}</b></div>
        <div>{t("snake.best")}<b>{best}</b></div>
      </header>
      <section>
        <button disabled={status !== "ready" && !finished} aria-pressed={wrap}
          onClick={() => setWrap(!wrap)}>{t(wrap ? "snake.wrap" : "snake.classic")}</button>
        {status === "playing" && <button onClick={() => setStatus("paused")}>{t("game.pause")}</button>}
        {status !== "ready" && <button onClick={() => newGame(true)}>{t("snake.newGame")}</button>}
      </section>
      <div className="snake-stage">
      <div className="snake-field"
        onTouchStart={e => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
        onTouchEnd={e => {
          if (!touch.current) return;
          const dx = e.changedTouches[0].clientX - touch.current.x;
          const dy = e.changedTouches[0].clientY - touch.current.y;
          touch.current = null;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 12) return;
          turn(Math.abs(dx) > Math.abs(dy) ? dx > 0 ? "right" : "left" : dy > 0 ? "down" : "up");
        }}>
        <svg viewBox="0 0 400 400" aria-hidden="true">
          {snake.map(({ x, y }, i) => (
            <g key={i} transform={`translate(${x * 20 + 10} ${y * 20 + 10}) rotate(${i ? 0 : angle})`}>
              <rect x="-9.5" y="-9.5" width="19" height="19" rx={i ? 6 : 8}
                fill={i ? "#3adcb2" : "#cbff86"} opacity={1 - i / snake.length * .55} />
              {!i && <><circle cx="4" cy="-4" r="2" /><circle cx="4" cy="4" r="2" /></>}
            </g>
          ))}
          {status !== "won" && <g transform={`translate(${food.x * 20 + 10} ${food.y * 20 + 10})`}>
            <circle r="8" fill="#ff636e" style={{ filter: "drop-shadow(0 0 7px #ff627699)" }} />
            <circle cx="-3" cy="-3" r="2" fill="#ffd3bc" />
            <path d="M0 -6 Q0 -11 7 -10 Q6 -5 0 -6" fill="#aced74"/>
          </g>}
        </svg>
        {status !== "playing" && <div className="snake-prompt">
          <strong>{t(finished ? status === "won" ? "snake.won" : "snake.gameOver" : status === "ready" ? "snake.goal" : "snake.paused")}</strong>
          {finished && <span>{t("snake.score")} · {score}</span>}
          <button onClick={() => finished ? newGame() : setStatus("playing")}>
            {t(finished ? "snake.tryAgain" : status === "ready" ? "game.start" : "game.resume")}
          </button>
        </div>}
      </div>
      </div>
      <small>{t("snake.hint")}</small>
    </div>
  );
}
