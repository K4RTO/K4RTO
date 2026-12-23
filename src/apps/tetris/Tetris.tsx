"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWindowManager } from "@/contexts/WindowManagerContext";
import type { AppComponentProps } from "@/apps/registry";
import { GamePanel } from "@/components/shared/GamePanel";
import { skins, useProgress } from "@/apps/arcade/progress";
import { useSystem, useT } from "@/contexts/SystemContext";

/**
 * Tetris — classic 10×20 falling-block puzzle.
 *
 * Implementation notes:
 *  - 7-bag randomizer: each "bag" is a shuffled copy of the 7 tetrominoes, so
 *    the player is guaranteed to see every piece exactly once per 7 spawns.
 *    Vastly better feel than naive uniform-random.
 *  - SRS (Super Rotation System): pieces rotate by transforming a 4×4 (I) or
 *    3×3 (J/L/S/Z/T) cell grid. Wall kicks not implemented (would add ~80
 *    lines for SRS kick tables); rotation just fails if the new position
 *    collides, which is acceptable for an MVP and rarely felt.
 *  - Locking: when soft-drop or gravity can't move the piece down, it locks
 *    into the board on the NEXT tick. Lines are scanned and cleared, then a
 *    new piece spawns. Top-out (spawn collision) ends the game.
 *  - Scoring follows the standard guidelines:
 *      single 100, double 300, triple 500, tetris 800 — all × (level + 1)
 *      soft drop +1/cell, hard drop +2/cell
 *  - Level rises every 10 cleared lines; tick interval shortens accordingly.
 *  - All state lives in React; the game loop is a single setTimeout that
 *    reschedules itself, so pause / level-change / mode-change don't have to
 *    fight an interval lifecycle.
 */

type Cell = string | null;          // color string, or null = empty
type Board = Cell[][];
type Piece = {
  shape: number[][];                // 0/1 grid of the rotated piece
  color: string;
  type: TetrominoKey;
  x: number;
  y: number;
};
type TetrominoKey = "I" | "O" | "T" | "S" | "Z" | "J" | "L";
type Status = "won" | "playing" | "paused" | "over";

const COLS = 10;
const ROWS = 20;
const STORAGE_KEY = "tetris_best_v1";

// Canonical tetromino base shapes (rotation 0). Colors mirror the Tetris
// Company guideline palette so each piece is instantly recognizable.
const TETROMINOES: Record<TetrominoKey, { shape: number[][]; color: string }> = {
  I: { color: "#06b6d4", shape: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ]},
  O: { color: "#eab308", shape: [
    [1, 1],
    [1, 1],
  ]},
  T: { color: "#a855f7", shape: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ]},
  S: { color: "#22c55e", shape: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ]},
  Z: { color: "#ef4444", shape: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ]},
  J: { color: "#3b82f6", shape: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ]},
  L: { color: "#f97316", shape: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ]},
};
const ALL_PIECES: TetrominoKey[] = ["I", "O", "T", "S", "Z", "J", "L"];

function emptyBoard(): Board {
  return Array.from({ length: ROWS }, () => Array<Cell>(COLS).fill(null));
}

/** Fisher-Yates shuffle, returning a new array. */
function shuffle<T>(arr: T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Rotate a square 2D grid 90° clockwise. */
function rotateCW(grid: number[][]): number[][] {
  const n = grid.length;
  const out = Array.from({ length: n }, () => Array(n).fill(0));
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) out[c][n - 1 - r] = grid[r][c];
  return out;
}
function rotateCCW(grid: number[][]): number[][] {
  return rotateCW(rotateCW(rotateCW(grid)));
}

function makePiece(type: TetrominoKey): Piece {
  const { shape, color } = TETROMINOES[type];
  // Spawn centered horizontally at y=0.
  return {
    shape: shape.map((row) => row.slice()),
    color,
    type,
    x: Math.floor((COLS - shape.length) / 2),
    y: 0,
  };
}

/** Does the piece (at its proposed x/y/shape) fit on the board without
 *  overlapping locked cells or running off the edges? */
function fits(board: Board, piece: Piece): boolean {
  const { shape, x, y } = piece;
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const bx = x + c;
      const by = y + r;
      if (bx < 0 || bx >= COLS || by >= ROWS) return false;
      if (by >= 0 && board[by][bx] !== null) return false;
    }
  }
  return true;
}

/** Stamp a piece into the board (immutable copy). */
function lock(board: Board, piece: Piece): Board {
  const next = board.map((row) => row.slice());
  for (let r = 0; r < piece.shape.length; r++) {
    for (let c = 0; c < piece.shape[r].length; c++) {
      if (piece.shape[r][c]) {
        const bx = piece.x + c;
        const by = piece.y + r;
        if (by >= 0 && by < ROWS) next[by][bx] = piece.color;
      }
    }
  }
  return next;
}

/** Scan the board for full rows, remove them, and shift everything above
 *  down. Returns the cleaned board AND the number of lines that were
 *  cleared (so the caller can score). */
function clearLines(board: Board): { board: Board; cleared: number } {
  const survivors: Cell[][] = [];
  let cleared = 0;
  for (const row of board) {
    if (row.every((c) => c !== null)) cleared++;
    else survivors.push(row);
  }
  while (survivors.length < ROWS) survivors.unshift(Array<Cell>(COLS).fill(null));
  return { board: survivors, cleared };
}

/** Standard guidelines: 1/2/3/4 line clears worth 100/300/500/800, scaled
 *  by current level (level + 1). */
const LINE_SCORES = [0, 100, 300, 500, 800];

function landing(board: Board, piece: Piece) {
  let y = piece.y;
  while (fits(board, { ...piece, y: y + 1 })) y++;
  return { ...piece, y };
}

function loadBest(): number {
  if (typeof window === "undefined") return 0;
  try {
    return parseInt(localStorage.getItem(STORAGE_KEY) || "0", 10) || 0;
  } catch { return 0; }
}

/** Tick interval (ms) for a given level. Classic NES curve roughly: starts
 *  at 800ms, halves by level 9, floors at ~80ms by level 19. */
function tickIntervalForLevel(level: number): number {
  if (level <= 8) return 800 - level * 80;
  if (level <= 12) return 100;
  if (level <= 18) return 80;
  return 60;
}

export default function Tetris(_props: AppComponentProps) {
  const t = useT();
  const { state } = useWindowManager();
  const active = state.windowOrder.findLast(id => state.windows.get(id)?.status !== "minimized") === _props.windowId;
  const [board, setBoard] = useState<Board>(emptyBoard);
  const [piece, setPiece] = useState<Piece | null>(null);
  const [bag, setBag] = useState<TetrominoKey[]>(() => shuffle(ALL_PIECES));
  const [nextQueue, setNextQueue] = useState<TetrominoKey[]>([]);
  const [score, setScore] = useState(0);
  const [level, setLevel] = useState(0);
  const zh = useSystem().lang === "zh";
  const [stage, setStage] = useState(0);
  const target = [0, 2, 5, 8, 11, 14, 16, 18, 20, 22, 24][stage];
  const [held, setHeld] = useState<TetrominoKey | null>(null);
  const [usedHold, setUsedHold] = useState(false);
  const accent = skins[useProgress().skin];
  const [lines, setLines] = useState(0);
  const [best, setBest] = useState(loadBest);
  const [status, setStatus] = useState<Status>("playing");

  // Refs that the game loop reads — avoids recomputing the loop's deps on
  // every render-causing state change.
  const gesture = useRef<{x:number;y:number}|null>(null);
  const boardRef = useRef(board);
  const pieceRef = useRef(piece);
  const statusRef = useRef(status);
  const levelRef = useRef(level);
  useEffect(() => { boardRef.current = board; }, [board]);
  useEffect(() => { pieceRef.current = piece; }, [piece]);
  useEffect(() => { statusRef.current = status; }, [status]);
  useEffect(() => { levelRef.current = level; }, [level]);

  /** Pull the next piece from the 7-bag, refilling when empty. */
  const drawNext = useCallback((currentBag: TetrominoKey[]): { piece: Piece; bag: TetrominoKey[]; queue: TetrominoKey[] } => {
    let b = currentBag.slice();
    if (b.length < 4) b = b.concat(shuffle(ALL_PIECES));
    const type = b.shift()!;
    return { piece: makePiece(type), bag: b, queue: b.slice(0, 3) };
  }, []);

  /** Try to spawn a new piece. If it collides immediately, it's a top-out. */
  const spawnPiece = useCallback(() => {
    const { piece: p, bag: b, queue } = drawNext(bag);
    if (!fits(boardRef.current, p)) {
      setStatus("over");
      // Persist best score if this run beat the previous record.
      setBest((prev) => {
        if (score > prev) {
          try { localStorage.setItem(STORAGE_KEY, String(score)); } catch {}
          return score;
        }
        return prev;
      });
      return;
    }
    setPiece(p);
    setBag(b);
    setNextQueue(queue);
  }, [bag, drawNext, score]);

  const hold = useCallback(() => {
    if (status !== "playing" || !piece || usedHold) return;
    setHeld(piece.type);
    setUsedHold(true);
    if (!held) setPiece(null);
    else {
      const replacement = makePiece(held);
      if (fits(board, replacement)) setPiece(replacement);
      else setStatus("over");
    }
  }, [board, piece, held, status, usedHold]);

  /** Move the active piece by (dx, dy) and return whether the move stuck. */
  const tryMove = useCallback((dx: number, dy: number) => {
    const p = pieceRef.current;
    if (!p) return false;
    let moved = p;
    for (let step = 0; step < Math.max(1, Math.abs(dx)); step++) {
      const candidate = { ...moved, x: moved.x + Math.sign(dx), y: moved.y + dy };
      if (!fits(boardRef.current, candidate)) break;
      moved = candidate;
    }
    if (moved === p) return false;
    setPiece(moved);
    return true;
  }, []);

  /** Lock the current piece into the board, scan for line clears, score,
   *  bump level, and spawn the next piece. */
  const lockAndScore = useCallback((p = pieceRef.current) => {
    if (!p) return;
    const locked = lock(boardRef.current, p);
    const { board: cleaned, cleared } = clearLines(locked);
    setBoard(cleaned);
    setUsedHold(false);
    if (target && lines + cleared >= target) setStatus("won");
    if (cleared > 0) {
      setScore((s) => s + LINE_SCORES[cleared] * (levelRef.current + 1));
      setLines((prev) => {
        const next = prev + cleared;
        const newLevel = Math.floor(next / 10);
        if (newLevel > levelRef.current) setLevel(newLevel);
        return next;
      });
    }
    setPiece(null);
    // Spawning is delegated to the effect below, which fires whenever piece becomes null.
  }, [target, lines]);

  /** Move down one cell; if blocked, lock + spawn. Called by gravity tick and soft-drop. */
  const stepDown = useCallback(() => {
    if (!tryMove(0, 1)) lockAndScore();
  }, [tryMove, lockAndScore]);

  // Auto-spawn whenever piece is null and we're still playing — keeps the
  // lockAndScore / topout / first-spawn paths uniform.
  useEffect(() => {
    if (piece === null && status === "playing") {
      spawnPiece();
    }
  }, [piece, status, spawnPiece]);

  // Gravity timer — self-rescheduling setTimeout so level changes pick up the
  // new interval naturally without needing to tear down a setInterval.
  useEffect(() => {
    if (status !== "playing") return;
    const id = setTimeout(() => {
      stepDown();
    }, tickIntervalForLevel(level));
    return () => clearTimeout(id);
  }, [board, piece, status, level, stepDown]);

  const rotate = useCallback((dir: "cw" | "ccw") => {
    const p = pieceRef.current;
    if (!p) return;
    // O piece rotation is a no-op (it's symmetric); skipping avoids a
    // pointless setPiece on every Up press.
    if (p.type === "O") return;
    const newShape = dir === "cw" ? rotateCW(p.shape) : rotateCCW(p.shape);
    const candidate = { ...p, shape: newShape };
    if (fits(boardRef.current, candidate)) setPiece(candidate);
  }, []);

  const hardDrop = useCallback(() => {
    const p = pieceRef.current;
    if (!p) return;
    const landed = landing(boardRef.current, p);
    setScore(s => s + (landed.y - p.y) * 2);
    lockAndScore(landed);
  }, [lockAndScore]);

  const newGame = useCallback((next = stage) => {
    setStage(next);
    setBoard(emptyBoard());
    setBag(shuffle(ALL_PIECES));
    setNextQueue([]);
    setScore(0);
    setLevel(Math.floor(next * 0.7));
    setHeld(null);
    setUsedHold(false);
    setLines(0);
    setStatus("playing");
    setPiece(null);
  }, [stage]);

  useEffect(() => {
    if (!active) setStatus(s => s === "playing" ? "paused" : s);
  }, [active]);

  // Keyboard input — global, so users don't have to focus the canvas first.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!active || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLElement && (e.target.isContentEditable ||
          e.target.matches("input, textarea, select") || (e.key === " " && e.target.closest("button")))) return;
      if (document.querySelector("[data-overlay],.menu-list,dialog[open]")) return;
      if (e.key === " " || e.key === "p" || e.key === "P") {
        if (statusRef.current === "playing") { e.preventDefault(); setStatus("paused"); return; }
        if (statusRef.current === "paused")  { e.preventDefault(); setStatus("playing"); return; }
      }
      if (statusRef.current !== "playing") return;
      if (e.key === "ArrowLeft")  { e.preventDefault(); tryMove(-1, 0); }
      else if (e.key === "ArrowRight") { e.preventDefault(); tryMove(1, 0); }
      else if (e.key === "ArrowDown")  { e.preventDefault(); if (tryMove(0, 1)) setScore((s) => s + 1); }
      else if (e.key === "ArrowUp" || e.key === "x" || e.key === "X") { e.preventDefault(); rotate("cw"); }
      else if (e.key === "z" || e.key === "Z") { e.preventDefault(); rotate("ccw"); }
      else if (e.key === "Shift") { e.preventDefault(); hardDrop(); }
      else if (e.key.toLowerCase() === "c" && !e.repeat) { e.preventDefault(); hold(); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, tryMove, rotate, hardDrop, hold]);

  // Render-time board: actual board + the active piece overlaid, for the grid
  // displayed to the user. Doesn't mutate state.
  const renderedBoard = useMemo<Board>(() => {
    const out = board.map((row) => row.slice());
    if (piece) {
      const ghost = landing(board, piece);
      ghost.shape.forEach((row, r) => row.forEach((v, c) => {
        if (v && ghost.y+r >= 0) out[ghost.y+r][ghost.x+c] = "ghost";
      }));
      for (let r = 0; r < piece.shape.length; r++) {
        for (let c = 0; c < piece.shape[r].length; c++) {
          if (!piece.shape[r][c]) continue;
          const bx = piece.x + c;
          const by = piece.y + r;
          if (by >= 0 && by < ROWS && bx >= 0 && bx < COLS) {
            out[by][bx] = piece.color;
          }
        }
      }
    }
    return out;
  }, [board, piece]);

  return (
    <div className="block-arena h-full flex flex-col select-none overflow-hidden" style={{ background: "linear-gradient(155deg,#302352,#10162c)", padding: 18, color: "#e6edf3", gap: 18 }}>
      <GamePanel appId="tetris" level={stage} onLevel={newGame}
        goal={stage ? (zh ? "消行 " : "Lines ") + lines + " / " + target : (zh ? "无尽模式" : "Endless")}
        result={status === "won" ? "won" : status === "over" ? "lost" : null} />
      <div className="block-layout">
      {/* Board (left) */}
      <div className="block-board"
        onTouchStart={e=>{
          const p=e.touches[0];
          gesture.current=e.touches.length===1 && status==="playing" ? {x:p.clientX,y:p.clientY} : null;
        }}
        onTouchCancel={()=>{gesture.current=null;}}
        onTouchEnd={e=>{
          const start=gesture.current;
          gesture.current=null;
          if(!start || status!=="playing") return;
          const dx=e.changedTouches[0].clientX-start.x, dy=e.changedTouches[0].clientY-start.y;
          if(Math.max(Math.abs(dx),Math.abs(dy))<10) rotate("cw");
          else if(Math.abs(dx)>Math.abs(dy)) tryMove(Math.sign(dx) * Math.min(5, Math.ceil(Math.abs(dx) / 44)), 0);
          else if(dy > 56 && dy > Math.abs(dx) * 1.5) hardDrop();
          else if(dy<0) rotate("ccw");
          else if(tryMove(0,1)) setScore(s=>s+1);
        }}
        style={{
          background: "#0f0f1a",
          border: "1px solid rgba(255,255,255,0.10)",
          borderRadius: 8,
          padding: 6,
          display: "grid",
          gridTemplateColumns: `repeat(${COLS}, 1fr)`,
          gridTemplateRows: `repeat(${ROWS}, 1fr)`,
          gap: 1,
          aspectRatio: `${COLS} / ${ROWS}`,
          width: "min(50cqh, 100cqw - 146px)",
          alignSelf: "center",
          flexShrink: 0,
          position: "relative",
        }}
      >
        {renderedBoard.flat().map((cell, i) => (
          <div
            key={i}
            style={{
              background: cell === "ghost" ? "#b5b3ff1a" : cell ? `linear-gradient(145deg,#ffffff61,transparent 48%,#08032055),${cell}` : "#15152a",
              borderRadius: 4,
              boxShadow: cell === "ghost" ? "inset 0 0 0 1px #c9ceff80" : cell ? "inset 2px 3px #ffffff52, inset -2px -3px #10043a45" : undefined,
            }}
          />
        ))}
        {status === "paused" && (
          <Overlay title={t("tetris.paused")} subtitle={t("tetris.pauseHint")} />
        )}
        {!stage && status === "over" && (
          <Overlay
            title={t("tetris.gameOver")}
            cta={t("tetris.tryAgain")}
            onCta={() => newGame()}
          />
        )}
      </div>

      {/* Side panel: score / level / next / hint */}
      <div className="block-side flex flex-col gap-2 overflow-y-auto" style={{ minWidth: 130, flex: 1 }}>
        <div className="grid grid-cols-2 gap-1.5">
          <SidePill label={t("tetris.score")} value={score} />
          <SidePill label={t("tetris.best")} value={best} />
          <SidePill label={t("tetris.level")} value={level} />
          <SidePill label={t("tetris.lines")} value={lines} />
        </div>

        {/* Next preview — only renders if we have at least one queued. */}
        {nextQueue.length > 0 && (
          <div
            style={{
              background: "#15152a",
              border: "1px solid rgba(255,255,255,0.10)",
              borderRadius: 8,
              padding: 10,
            }}
          >
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: "rgba(230,237,243,0.45)", marginBottom: 8 }}>
              {t("tetris.next").toUpperCase()}
            </div>
            <NextPreview type={nextQueue[0]} />
          </div>
        )}

        <button data-game-control="hold" disabled={usedHold || !piece || status !== "playing"} onClick={hold}
          style={{ background: accent, color: "#19142e", padding: 8, borderRadius: 10, fontWeight: 700, opacity: usedHold ? 0.6 : 1 }}>
          {zh ? "暂存" : "Hold"} (C) · {held ?? "—"}
          {held && <NextPreview type={held} />}
        </button>
        <div className="block-controls">
          <button disabled={status !== "playing"} aria-label={t("game.moveLeft")} onClick={() => tryMove(-1, 0)}>←</button>
          <button disabled={status !== "playing"} aria-label={t("game.rotate")} onClick={() => rotate("cw")}>↻</button>
          <button disabled={status !== "playing"} aria-label={t("game.moveRight")} onClick={() => tryMove(1, 0)}>→</button>
          <button data-game-control="drop" disabled={status !== "playing"} onClick={hardDrop}>{t("game.drop")}</button>
          <button data-game-control={status === "paused" ? "resume" : "pause"} disabled={status === "over" || status === "won"} onClick={() => setStatus(status === "playing" ? "paused" : "playing")}>
            {t(status === "playing" ? "game.pause" : "game.resume")}
          </button>
        </div>
        <button
          className="block-restart" onClick={() => newGame()}
          style={{
            marginTop: 6,
            background: "#a855f7",
            color: "white",
            fontSize: 13,
            fontWeight: 700,
            padding: "10px 14px",
            borderRadius: 8,
            border: "none",
            cursor: "pointer",
          }}
        >
          {t("tetris.newGame")}
        </button>

        <div style={{ fontSize: 11, color: "rgba(230,237,243,0.55)", lineHeight: 1.55, marginTop: 4 }}>
          <span className="block-desktop">{t("tetris.hint")}</span>
          <span className="block-phone">{zh?"轻点旋转 · 长滑多格 · 直下长滑到底":"Tap to rotate · Slide to move · Swipe straight down far to drop"}</span>
        </div>
      </div>
      </div>
    </div>
  );
}

function SidePill({ label, value }: { label: string; value: number }) {
  return (
    <div style={{ background: "#15152a", border: "1px solid rgba(255,255,255,0.10)", borderRadius: 8, padding: "7px 5px", textAlign: "center", overflowWrap: "anywhere" }}>
      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", color: "rgba(230,237,243,0.45)" }}>
        {label.toUpperCase()}
      </div>
      <div style={{ fontSize: value > 9999 ? 12 : 16, fontWeight: 800, lineHeight: 1.25 }}>{value}</div>
    </div>
  );
}

function NextPreview({ type }: { type: TetrominoKey }) {
  const { shape, color } = TETROMINOES[type];
  return (
    <div className="block-preview" style={{ display: "grid", gridTemplateColumns: `repeat(${shape.length}, 1fr)`, gap: 2, maxWidth: 88, marginInline: "auto" }}>
      {shape.flat().map((v, i) => (
        <div
          key={i}
          style={{
            aspectRatio: "1 / 1",
            background: v ? `linear-gradient(145deg,#fff6,transparent 50%,#08032055),${color}` : "transparent",
            borderRadius: 2,
            boxShadow: v ? "inset 0 0 0 1px rgba(255,255,255,0.18)" : undefined,
          }}
        />
      ))}
    </div>
  );
}

function Overlay({
  title,
  subtitle,
  cta,
  onCta,
}: {
  title: string;
  subtitle?: string;
  cta?: string;
  onCta?: () => void;
}) {
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: "rgba(15, 15, 30, 0.85)",
        backdropFilter: "blur(3px)",
        borderRadius: 6,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 12,
      }}
    >
      <div style={{ fontSize: 30, fontWeight: 800, color: "#e6edf3" }}>{title}</div>
      {subtitle && <div style={{ fontSize: 12, color: "rgba(230,237,243,0.6)" }}>{subtitle}</div>}
      {cta && onCta && (
        <button
          onClick={onCta}
          style={{
            background: "#a855f7",
            color: "white",
            fontSize: 14,
            fontWeight: 600,
            padding: "10px 20px",
            borderRadius: 6,
            border: "none",
            cursor: "pointer",
            marginTop: 6,
          }}
        >
          {cta}
        </button>
      )}
    </div>
  );
}
