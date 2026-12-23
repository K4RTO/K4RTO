"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWindowManager } from "@/contexts/WindowManagerContext";
import type { AppComponentProps } from "@/apps/registry";
import { DirectionPad, GamePanel } from "@/components/shared/GamePanel";
import { skins, useProgress } from "@/apps/arcade/progress";
import { useSystem, useT } from "@/contexts/SystemContext";

/**
 * 2048 — classic merge-the-tiles puzzle.
 *
 * 4×4 grid; arrow keys (or WASD) slide every tile in a direction. When two
 * tiles with the same value collide they merge into one tile worth their sum.
 * Each move spawns a new 2 (90%) or 4 (10%) in a random empty cell. Goal is
 * to reach 2048 (but the game continues after for the high-score chasers).
 *
 * State machine:
 *   playing  → moves change board, score, possibly transition to won/over
 *   won      → reached 2048 first time; user can keep playing
 *   over     → no legal moves remain
 *
 * Best score persists across sessions via localStorage so portfolio visitors
 * have something to chase on repeat visits.
 */

type Board = number[][];
type Direction = "up" | "down" | "left" | "right";
type Status = "playing" | "won" | "over";

const SIZE = 4;
const STORAGE_KEY = "game2048_best_v1";

// Tile colors mirror the original Gabriele Cirulli palette so the game is
// instantly recognizable. Higher tiles cap at the 2048+ orange.
const TILE_COLORS: Record<number, { bg: string; fg: string }> = {
  0:    { bg: "rgba(238, 228, 218, 0.18)", fg: "transparent" },
  2:    { bg: "#eee4da", fg: "#776e65" },
  4:    { bg: "#ede0c8", fg: "#776e65" },
  8:    { bg: "#f2b179", fg: "#f9f6f2" },
  16:   { bg: "#f59563", fg: "#f9f6f2" },
  32:   { bg: "#f67c5f", fg: "#f9f6f2" },
  64:   { bg: "#f65e3b", fg: "#f9f6f2" },
  128:  { bg: "#edcf72", fg: "#f9f6f2" },
  256:  { bg: "#edcc61", fg: "#f9f6f2" },
  512:  { bg: "#edc850", fg: "#f9f6f2" },
  1024: { bg: "#edc53f", fg: "#f9f6f2" },
  2048: { bg: "#edc22e", fg: "#f9f6f2" },
};
function tileColor(v: number) {
  return TILE_COLORS[v] ?? { bg: "#3c3a32", fg: "#f9f6f2" };
}

function emptyBoard(): Board {
  return Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
}

function clone(b: Board): Board {
  return b.map((row) => row.slice());
}

function emptyCells(b: Board): [number, number][] {
  const out: [number, number][] = [];
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (b[r][c] === 0) out.push([r, c]);
  return out;
}

/** Spawn a 2 (90%) or 4 (10%) in a random empty cell. Returns the new board
 *  AND the {r,c} of the just-spawned tile so the render layer can target it
 *  for a scale-in animation. */
function spawnTile(b: Board): { board: Board; spawned: { r: number; c: number } | null } {
  const cells = emptyCells(b);
  if (cells.length === 0) return { board: b, spawned: null };
  const [r, c] = cells[Math.floor(Math.random() * cells.length)];
  const next = clone(b);
  next[r][c] = Math.random() < 0.9 ? 2 : 4;
  return { board: next, spawned: { r, c } };
}

function initialBoard(): Board {
  const a = spawnTile(emptyBoard()).board;
  return spawnTile(a).board;
}

/** Slide + merge a single row leftward. Returns the new row, the score
 *  gained, and the indices in the OUTPUT row that received a merge this
 *  step — the render layer pops those cells to draw attention. */
function slideRow(row: number[]): { row: number[]; gained: number; mergedAt: number[] } {
  const compact = row.filter((v) => v !== 0);
  const merged: number[] = [];
  const mergedAt: number[] = [];
  let gained = 0;
  for (let i = 0; i < compact.length; i++) {
    if (i + 1 < compact.length && compact[i] === compact[i + 1]) {
      const m = compact[i] * 2;
      mergedAt.push(merged.length);
      merged.push(m);
      gained += m;
      i++;
    } else {
      merged.push(compact[i]);
    }
  }
  while (merged.length < SIZE) merged.push(0);
  return { row: merged, gained, mergedAt };
}

/** Generic move — rotate the board so that the requested direction becomes
 *  "left", slide each row, then rotate back. Returns the final board, score
 *  gained, whether anything changed, AND the set of cells (in the FINAL
 *  orientation) that absorbed a merge — used for the pop animation. */
function move(b: Board, dir: Direction): {
  board: Board;
  gained: number;
  changed: boolean;
  mergedCells: Set<string>;
} {
  let work = clone(b);
  // Rotate so that we always slide left.
  if (dir === "up") work = rotateLeft(work);
  else if (dir === "down") work = rotateRight(work);
  else if (dir === "right") work = work.map((r) => r.slice().reverse());

  let gained = 0;
  // Per-row merge indices in the rotated/reversed frame. We translate these
  // back into the final-orientation (r,c) keys below.
  const perRowMergeIndices: number[][] = [];
  const next: Board = work.map((row) => {
    const r = slideRow(row);
    gained += r.gained;
    perRowMergeIndices.push(r.mergedAt);
    return r.row;
  });

  // Translate (rotatedRow, rotatedCol) → final (r,c) based on the direction.
  function key(r: number, c: number): string { return `${r},${c}`; }
  const mergedCells = new Set<string>();
  for (let r = 0; r < SIZE; r++) {
    for (const c of perRowMergeIndices[r]) {
      // After the row-level slide, the row index is r and col is c in `next`
      // (left-slide frame). Undo whichever transform we applied above.
      let fr = r, fc = c;
      if (dir === "right") fc = SIZE - 1 - c;
      else if (dir === "up") { fr = c; fc = SIZE - 1 - r; }       // inverse of rotateLeft
      else if (dir === "down") { fr = SIZE - 1 - c; fc = r; }     // inverse of rotateRight
      mergedCells.add(key(fr, fc));
    }
  }

  let finalBoard: Board;
  if (dir === "up") finalBoard = rotateRight(next);
  else if (dir === "down") finalBoard = rotateLeft(next);
  else if (dir === "right") finalBoard = next.map((r) => r.slice().reverse());
  else finalBoard = next;

  return { board: finalBoard, gained, changed: !boardsEqual(b, finalBoard), mergedCells };
}

function rotateLeft(b: Board): Board {
  const out: Board = emptyBoard();
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) out[SIZE - 1 - c][r] = b[r][c];
  return out;
}
function rotateRight(b: Board): Board {
  const out: Board = emptyBoard();
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) out[c][SIZE - 1 - r] = b[r][c];
  return out;
}

function boardsEqual(a: Board, b: Board): boolean {
  for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) if (a[r][c] !== b[r][c]) return false;
  return true;
}

function hasAnyMove(b: Board): boolean {
  if (emptyCells(b).length > 0) return true;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const v = b[r][c];
      if (c + 1 < SIZE && b[r][c + 1] === v) return true;
      if (r + 1 < SIZE && b[r + 1][c] === v) return true;
    }
  }
  return false;
}

const CHALLENGES = [
  { target: 32, limit: 28 },
  { target: 64, limit: 54 },
  { target: 128, limit: 96 },
  { target: 128, limit: 82 },
  { target: 256, limit: 186 },
  { target: 256, limit: 164 },
  { target: 512, limit: 360 },
  { target: 512, limit: 314 },
  { target: 1024, limit: 640 },
  { target: 2048, limit: 1200 },
];

function moveStatus(board: Board, moves: number, target: number, limit: number, keepPlaying: boolean): Status {
  if (!keepPlaying && board.some(row => row.some(value => value >= target))) return "won";
  return moves >= limit || !hasAnyMove(board) ? "over" : "playing";
}

function loadBest(): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? parseInt(raw, 10) || 0 : 0;
  } catch { return 0; }
}

export default function Game2048(_props: AppComponentProps) {
  const t = useT();
  const zh = useSystem().lang === "zh";
  const [level, setLevel] = useState(0);
  const [moves, setMoves] = useState(0);
  const { target, limit } = CHALLENGES[level - 1] ?? { target: 2048, limit: Infinity };
  const { state } = useWindowManager();
  const active = state.windowOrder.findLast(id => state.windows.get(id)?.status !== "minimized") === _props.windowId;
  const [board, setBoard] = useState<Board>(() => initialBoard());
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(loadBest);
  const [status, setStatus] = useState<Status>("playing");
  // Distinguishes "won + kept playing" from "won (first time)" so the modal
  // doesn't keep re-appearing after the user dismisses it.
  const [keepPlaying, setKeepPlaying] = useState(false);

  const accent = skins[useProgress().skin];
  const [combo, setCombo] = useState(0);
  const [previous, setPrevious] = useState<{ board: Board; score: number; combo: number } | null>(null);
  function reset(nextLevel: number) {
    setCombo(0);
    setLevel(nextLevel);
    setMoves(0);
    setSpawnedCells(new Set());
    setMergedCells(new Set());
    touchStartRef.current = null;
    setPrevious(null);
    setBoard(initialBoard());
    setScore(0);
    setStatus("playing");
    setKeepPlaying(false);
  }
  const newGame = () => reset(level);

  // ── Animation state ──────────────────────────────────────────────────
  // Cells that just spawned (scale-in) and cells that just absorbed a merge
  // (pop). Cleared on a short timer so the animation only plays once per move.
  const [spawnedCells, setSpawnedCells] = useState<Set<string>>(new Set());
  const [mergedCells, setMergedCells] = useState<Set<string>>(new Set());
  const animClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (animClearTimerRef.current) clearTimeout(animClearTimerRef.current); }, []);

  // Track the current board in a ref so `apply` can read the latest committed
  // state without making setBoard's functional updater do the heavy lifting.
  // This lets us keep ALL side effects (scoring, animation stamps, status
  // transitions, the LS write) OUTSIDE the updater — which React's contract
  // requires updaters to be pure.
  const boardRef = useRef(board);
  useEffect(() => { boardRef.current = board; }, [board]);

  const apply = useCallback(
    (dir: Direction) => {
      if (status !== "playing") return;
      // Compute the move against the latest board (read via ref, not closure).
      const result = move(boardRef.current, dir);
      if (!result.changed) return;
      const spawn = spawnTile(result.board);
      const next = spawn.board;

      // Single state commit per logical move — board, score, best, animation
      // markers, and status all happen here in sequence, no nesting.
      setPrevious({ board: boardRef.current, score, combo });
      setBoard(next);
      setMoves(moves + 1);
      const streak = level && result.gained ? Math.min(5, combo + 1) : 0;
      setCombo(streak);
      const newScore = score + result.gained * Math.max(1, streak);
      setScore(newScore);
      if (!level && newScore > best) {
        setBest(newScore);
        try { localStorage.setItem(STORAGE_KEY, String(newScore)); } catch {}
      }
      setSpawnedCells(spawn.spawned ? new Set([`${spawn.spawned.r},${spawn.spawned.c}`]) : new Set());
      setMergedCells(result.mergedCells);
      if (animClearTimerRef.current) clearTimeout(animClearTimerRef.current);
      animClearTimerRef.current = setTimeout(() => {
        setSpawnedCells(new Set());
        setMergedCells(new Set());
      }, 280);

      setStatus(moveStatus(next, moves + 1, target, limit, keepPlaying));
    },
    [status, keepPlaying, score, best, moves, level, target, limit, combo],
  );

  // Keyboard input — global keydown so the game responds even when the inner
  // grid hasn't grabbed focus. We don't preventDefault on every key — only on
  // arrow / WASD so browser scroll and other shortcuts still work.
  const applyRef = useRef(apply);
  useEffect(() => { applyRef.current = apply; }, [apply]);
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
      if (dir) {
        e.preventDefault();
        applyRef.current(dir);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active]);

  // Touch/swipe — basic threshold detection. Useful on trackpad gestures too.
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = useCallback((e: React.TouchEvent) => {
    const t0 = e.touches[0];
    touchStartRef.current = e.touches.length !== 1 ? null : { x: t0.clientX, y: t0.clientY };
  }, []);
  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    const t1 = e.changedTouches[0];
    const dx = t1.clientX - start.x;
    const dy = t1.clientY - start.y;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (Math.max(ax, ay) < 24 || Math.abs(ax - ay) < 8) return;
    if (ax > ay) apply(dx > 0 ? "right" : "left");
    else         apply(dy > 0 ? "down" : "up");
  }, [apply]);

  const dismissWonModal = useCallback(() => {
    setKeepPlaying(true);
    setStatus(hasAnyMove(board) ? "playing" : "over");
  }, [board]);

  // Flatten the board into render-friendly tiles. We give each tile a stable
  // key from (row,col) so the grid doesn't churn on every move; smarter
  // animation would track tile identity through merges, but for portfolio
  // purposes the simple version reads fine.
  const tiles = useMemo(() => {
    const out: { r: number; c: number; v: number }[] = [];
    for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) out.push({ r, c, v: board[r][c] });
    return out;
  }, [board]);

  return (
    <div
      className="h-full flex flex-col select-none overflow-hidden"
      style={{ position: "relative", background: "linear-gradient(145deg,#fffbef,#f4d8bc)", padding: "8px 12px 12px", gap: 10 }}
    >
      <GamePanel appId="game2048" level={level} onLevel={reset}
        goal={level ? (zh ? `合成 ${target} · 剩 ${limit - moves} 步` : `Reach ${target} · ${limit - moves} moves left`) : (zh ? "方向键或滑动合成 2048" : "Arrows or swipe · 2048")}
        result={!level || status === "playing" ? null : status === "won" ? "won" : "lost"} />
      <div className="flex items-center justify-between flex-shrink-0">
        <button className="tile-undo" onClick={newGame} title={t("game2048.newGame")}
          aria-label={t("game2048.newGame")} style={{ fontSize: 20, width: 38 }}>↻</button>
        <ScorePill label={combo > 1 ? (zh ? "连击 ×" : "Combo ×") + combo : t("game2048.score")} value={score} />
        <ScorePill label={level ? (zh ? "最大" : "Peak") : t("game2048.best")} value={level ? Math.max(...board.flat()) : best} />
        <button data-game-control="undo" className="tile-undo" disabled={!previous || status !== "playing"} onClick={() => {
          if (!previous) return;
          setBoard(previous.board);
          setScore(previous.score);
          setCombo(previous.combo);
          setMoves(moves - 1);
          setSpawnedCells(new Set());
          setMergedCells(new Set());
          setStatus("playing");
          setPrevious(null);
        }}>{t("menu.edit.undo")}</button>

      </div>

      {/* Grid */}
      <div className="flex-1 min-h-0 flex items-center justify-center" style={{ containerType: "size" }}>
        <div
          className="number-board"
          onTouchCancel={()=>{touchStartRef.current=null;}}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          style={{
            touchAction: "none",
            position: "relative",
            background: "linear-gradient(150deg,#b7977f,#876250)",
            borderRadius: 18,
            boxShadow: "inset 0 2px 3px #fff6,0 5px #6c4b40,0 10px 18px #703d2728",
            padding: 8,
            display: "grid",
            gridTemplateColumns: `repeat(${SIZE}, 1fr)`,
            gridTemplateRows: `repeat(${SIZE}, 1fr)`,
            gap: 8,
            width: "min(100cqw, 100cqh - 6px, 420px)",
            aspectRatio: "1 / 1",
          }}
        >
          {tiles.map(({ r, c, v }) => {
            const color = tileColor(v);
            const fs = v >= 1024 ? 22 : v >= 128 ? 26 : v >= 16 ? 30 : 34;
            const cellKey = `${r},${c}`;
            const isSpawn = spawnedCells.has(cellKey);
            const isMerge = mergedCells.has(cellKey);
            return (
              <div
                key={`${r}-${c}`}
                // Spawn / merge both target the SAME animation slot; merge
                // takes precedence (a merged-into cell can never also be a
                // spawn target in the same tick).
                className={isMerge ? "tile-pop" : isSpawn ? "tile-spawn" : undefined}
                style={{
                  background: v === 2 ? accent : color.bg,
                  color: color.fg,
                  borderRadius: "15%",
                  backgroundImage: v ? "linear-gradient(155deg,#fff5,transparent 48%,#712e1515)" : undefined,
                  boxShadow: v ? "inset 0 3px 1px #fffb, inset 0 -5px 1px #63270938, 0 2px 3px #41281944" : "inset 0 3px 5px #45280f52",
                  textShadow: v > 4 ? "0 2px 2px #722e1877" : "0 1px 1px #fff",
                  paddingBottom: 3,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: `min(${fs}px, ${fs / 3}cqmin)`,
                  fontWeight: 800,
                  transition: "background-color 0.12s ease",
                }}
              >
                {v > 0 ? v : ""}
              </div>
            );
          })}

          {/* Win overlay — dismissable, then keep playing */}
          {!level && status === "won" && (
            <Overlay
              title={t("game2048.youWin")}
              cta={t("game2048.keepPlaying")}
              secondaryCta={t("game2048.newGame")}
              onCta={dismissWonModal}
              onSecondary={newGame}
            />
          )}
          {/* Game over overlay — only path forward is new game */}
          {!level && status === "over" && (
            <Overlay
              title={t("game2048.gameOver")}
              cta={t("game2048.tryAgain")}
              onCta={newGame}
            />
          )}
        </div>
      </div>
      <DirectionPad move={apply} disabled={status !== "playing"}/>
    </div>
  );
}

function ScorePill({ label, value }: { label: string; value: number }) {
  return (
    <div
      style={{
        background: "#88634e",
        color: "#f9f6f2",
        padding: "5px 10px",
        borderRadius: 10,
        minWidth: 70,
        textAlign: "center",
      }}
    >
      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", opacity: 0.75 }}>{label.toUpperCase()}</div>
      <div style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.1 }}>{value}</div>
    </div>
  );
}

function Overlay({
  title,
  cta,
  secondaryCta,
  onCta,
  onSecondary,
}: {
  title: string;
  cta: string;
  secondaryCta?: string;
  onCta: () => void;
  onSecondary?: () => void;
}) {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: "rgba(238, 228, 218, 0.75)",
        borderRadius: 8,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 16,
        backdropFilter: "blur(2px)",
      }}
    >
      <div style={{ fontSize: 40, fontWeight: 800, color: "#776e65", textAlign: "center" }}>{title}</div>
      <div className="flex gap-2">
        <button
          onClick={onCta}
          style={{
            background: "#8f7a66",
            color: "#f9f6f2",
            fontSize: 14,
            fontWeight: 700,
            padding: "10px 18px",
            borderRadius: 6,
            border: "none",
            cursor: "pointer",
          }}
        >
          {cta}
        </button>
        {secondaryCta && onSecondary && (
          <button
            onClick={onSecondary}
            style={{
              background: "rgba(143, 122, 102, 0.2)",
              color: "#776e65",
              fontSize: 14,
              fontWeight: 700,
              padding: "10px 18px",
              borderRadius: 6,
              border: "none",
              cursor: "pointer",
            }}
          >
            {secondaryCta}
          </button>
        )}
      </div>
    </div>
  );
}
