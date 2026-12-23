"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AppComponentProps } from "@/apps/registry";
import { GamePanel } from "@/components/shared/GamePanel";
import { skins, useProgress } from "@/apps/arcade/progress";
import { useSystem, useT } from "@/contexts/SystemContext";

/**
 * Minesweeper — classic Windows / macOS port of the original Microsoft game.
 *
 * Three difficulty presets matching the canonical Windows numbers:
 *   Beginner     9×9    10 mines
 *   Intermediate 16×16  40 mines
 *   Expert       16×30  99 mines
 *
 * Rules:
 *   - Left-click an unrevealed cell → reveal it. If it's a mine you lose.
 *     If it's empty (zero adjacent mines), recursively flood-reveal neighbors.
 *   - Right-click an unrevealed cell → toggle a flag mark.
 *   - You win when every non-mine cell has been revealed.
 *
 * Best time per difficulty is persisted to localStorage.
 */

type Difficulty = "beginner" | "intermediate" | "expert";
type Status = "ready" | "playing" | "won" | "lost";

interface Cell {
  rock: boolean;
  mine: boolean;
  revealed: boolean;
  flagged: boolean;
  neighbors: number;   // count of adjacent mines (0 if cell is a mine)
}

interface Preset {
  rows: number;
  cols: number;
  mines: number;
}

const PRESETS: Record<Difficulty, Preset> = {
  beginner:     { rows: 9,  cols: 9,  mines: 10 },
  intermediate: { rows: 16, cols: 16, mines: 40 },
  expert:       { rows: 16, cols: 30, mines: 99 },
};

const STORAGE_KEY_PREFIX = "minesweeper_best_v1_";

function makeEmptyBoard(rows: number, cols: number, level = 0): Cell[][] {
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => ({
      rock: level > 3 && Math.min(r, rows - 1 - r) + Math.min(c, cols - 1 - c) < Math.floor((level - 1) / 3),
      mine: false,
      revealed: false,
      flagged: false,
      neighbors: 0,
    })),
  );
}

/** Plant mines randomly, AVOIDING the first-click cell (and ideally its
 *  neighbors so the first click always opens an empty area). This is the
 *  standard "safe first click" behavior — without it the game frequently
 *  ends on click one and feels broken. */
function plantMines(board: Cell[][], firstClickRow: number, firstClickCol: number, mineCount: number) {
  const rows = board.length;
  const cols = board[0].length;
  const forbidden = new Set<string>();
  for (let r = firstClickRow - 1; r <= firstClickRow + 1; r++) {
    for (let c = firstClickCol - 1; c <= firstClickCol + 1; c++) {
      if (r >= 0 && r < rows && c >= 0 && c < cols) forbidden.add(`${r},${c}`);
    }
  }
  // Pool of placeable cells
  const pool: [number, number][] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (!board[r][c].rock && !forbidden.has(`${r},${c}`)) pool.push([r, c]);
  }
  // Fisher-Yates partial shuffle to pick `mineCount` cells uniformly.
  const limit = Math.min(mineCount, pool.length);
  for (let i = 0; i < limit; i++) {
    const j = i + Math.floor(Math.random() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  for (let i = 0; i < limit; i++) {
    const [r, c] = pool[i];
    board[r][c].mine = true;
  }
  // Compute neighbor counts
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (board[r][c].mine) continue;
      let n = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && board[nr][nc].mine) n++;
      }
      board[r][c].neighbors = n;
    }
  }
}

function cloneBoard(b: Cell[][]): Cell[][] {
  return b.map((row) => row.map((c) => ({ ...c })));
}

/** Iterative flood-fill reveal: when a 0-neighbor cell is revealed, reveal
 *  all reachable 0-neighbor cells plus their numbered borders. Recursion
 *  would blow the stack on the Expert (16×30) preset; an explicit queue is
 *  safer and faster. */
function floodReveal(b: Cell[][], startR: number, startC: number) {
  const rows = b.length;
  const cols = b[0].length;
  const queue: [number, number][] = [[startR, startC]];
  while (queue.length > 0) {
    const [r, c] = queue.shift()!;
    const cell = b[r][c];
    if (cell.rock || cell.revealed || cell.flagged || cell.mine) continue;
    cell.revealed = true;
    if (cell.neighbors === 0) {
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr, nc = c + dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) queue.push([nr, nc]);
      }
    }
  }
}

function revealTargets(board: Cell[][], r: number, c: number): [number, number][] {
  const cell = board[r][c];
  if (cell.rock || cell.flagged) return [];
  if (!cell.revealed) return [[r, c]];
  if (!cell.neighbors) return [];

  const covered: [number, number][] = [];
  let flags = 0;
  for (let y = r - 1; y <= r + 1; y++) {
    for (let x = c - 1; x <= c + 1; x++) {
      const near = board[y]?.[x];
      if (!near || near.rock || near.revealed) continue;
      if (near.flagged) flags++;
      else covered.push([y, x]);
    }
  }
  return flags === cell.neighbors ? covered : [];
}

const CHALLENGES = [
  { rows: 8, cols: 8, mines: 8, target: 50 },
  { rows: 9, cols: 10, mines: 14, target: 68 },
  { rows: 10, cols: 11, mines: 20, target: 84 },
  { rows: 11, cols: 11, mines: 22, target: 90 },
  { rows: 11, cols: 12, mines: 25, target: 98 },
  { rows: 12, cols: 12, mines: 28, target: 106 },
  { rows: 12, cols: 14, mines: 32, target: 118 },
  { rows: 13, cols: 14, mines: 36, target: 128 },
  { rows: 14, cols: 14, mines: 40, target: 139 },
  { rows: 14, cols: 16, mines: 46, target: 150 },
];

function countSafe(board: Cell[][]) {
  return board.flat().filter(cell => cell.revealed && !cell.mine).length;
}

function loadBest(diff: Difficulty): number | null {
  if (typeof window === "undefined") return null;
  try {
    const v = localStorage.getItem(STORAGE_KEY_PREFIX + diff);
    return v ? parseInt(v, 10) : null;
  } catch { return null; }
}

// Number-tile colors lift the look directly from classic Windows Minesweeper
// (blue=1, green=2, red=3, etc) — they're chromatic mnemonics players know.
const NUM_COLORS: Record<number, string> = {
  1: "#1976d2", 2: "#388e3c", 3: "#d32f2f", 4: "#7b1fa2",
  5: "#5d4037", 6: "#0097a7", 7: "#212121", 8: "#616161",
};

export default function Minesweeper(_props: AppComponentProps) {
  const t = useT();
  const [difficulty, setDifficulty] = useState<Difficulty>("beginner");
  const zh = useSystem().lang === "zh";
  const [level, setLevel] = useState(0);
  const preset = CHALLENGES[level - 1] ?? PRESETS[difficulty];
  const target = level ? CHALLENGES[level - 1].target : preset.rows * preset.cols - preset.mines;
  const [flagMode, setFlagMode] = useState(false);
  const [board, setBoard] = useState<Cell[][]>(() => makeEmptyBoard(preset.rows, preset.cols));
  const [status, setStatus] = useState<Status>("ready");
  const [startTime, setStartTime] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [best, setBest] = useState<number | null>(() => loadBest("beginner"));

  function reset(nextLevel: number, diff = difficulty) {
    const next = CHALLENGES[nextLevel - 1] ?? PRESETS[diff];
    setLevel(nextLevel);
    setDifficulty(diff);
    setFlagMode(false);
    setBoard(makeEmptyBoard(next.rows, next.cols, nextLevel));
    setStatus("ready");
    setStartTime(null);
    setElapsed(0);
    setBest(loadBest(diff));
  }

  // Live elapsed-time counter while the user is mid-game. Cheap: a single
  // 250ms interval reading wall-clock; no timer math needed elsewhere.
  useEffect(() => {
    if (status !== "playing" || startTime === null) return;
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - startTime) / 1000)), 250);
    return () => clearInterval(id);
  }, [status, startTime]);

  function handleReveal(r: number, c: number) {
    if (status === "won" || status === "lost") return;
    const targets = revealTargets(board, r, c);
    if (!targets.length) return;
    const working = cloneBoard(board);
    const runStart = startTime ?? Date.now();
    if (status === "ready") {
      plantMines(working, r, c, preset.mines);
      setStatus("playing");
      setStartTime(runStart);
    }
    if (targets.some(([y, x]) => working[y][x].mine)) {
      for (const row of working) for (const cell of row) if (cell.mine) cell.revealed = true;
      setStatus("lost");
    } else {
      for (const [y, x] of targets) floodReveal(working, y, x);
      if (countSafe(working) >= target) {
        setStatus("won");
        const seconds = Math.floor((Date.now() - runStart) / 1000);
        setElapsed(seconds);
        const current = loadBest(difficulty);
        if (!level && (current === null || seconds < current)) {
          try { localStorage.setItem(STORAGE_KEY_PREFIX + difficulty, String(seconds)); } catch {}
          setBest(seconds);
        }
      }
    }
    setBoard(working);
  }

  const handleFlag = useCallback(
    (r: number, c: number) => {
      if (status === "won" || status === "lost") return;
      setBoard((prev) => {
        const cell = prev[r][c];
        if (cell.rock || cell.revealed) return prev;
        const next = cloneBoard(prev);
        next[r][c].flagged = !next[r][c].flagged;
        return next;
      });
    },
    [status],
  );

  const flagCount = useMemo(() => {
    let n = 0;
    for (const row of board) for (const c of row) if (c.flagged) n++;
    return n;
  }, [board]);
  const minesRemaining = preset.mines - flagCount;

  const cellSize = level ? 36 : difficulty === "expert" ? 22 : difficulty === "intermediate" ? 26 : 34;
  const progress = `${countSafe(board)}/${target}`;

  return (
    <div
      className="h-full flex flex-col select-none overflow-hidden"
      style={{ position: "relative", background: "linear-gradient(145deg,#ebfafc,#b2d0df)", padding: 8, gap: 8 }}
    >
      <GamePanel appId="minesweeper" level={level} onLevel={n => reset(n)}
        goal={zh ? `探明安全格 ${progress}` : `Safe cells ${progress}`}
        result={level && (status === "won" || status === "lost") ? status : null} />
      <div className="flex items-center justify-center flex-wrap gap-2 flex-shrink-0">
        {!level && (Object.keys(PRESETS) as Difficulty[]).map((d) => (
          <button
            key={d}
            onClick={() => reset(0, d)}
            style={{
              padding: "6px 8px",
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 600,
              border: "1px solid #98b6c4",
              background: difficulty === d ? "#21556a" : "#fff9",
              color: difficulty === d ? "white" : "#21556a",
              cursor: "pointer",
            }}
          >
            {t(`minesweeper.diff.${d}`)}
          </button>
        ))}
        {level > 3 && <small style={{color:"#21556a"}}>{zh ? "山岩不可探测" : "Rocks are blocked"}</small>}
        <button data-game-control="flag" disabled={status === "won" || status === "lost"} className="mine-flag" aria-pressed={flagMode} onClick={() => setFlagMode(!flagMode)}>
          ⚑ {t("game.flag")}
        </button>
      </div>

      {/* Score panel — mines remaining, smiley reset, timer (classic LED look) */}
      <div
        className="flex items-center justify-between flex-shrink-0"
        style={{
          background: "#36657b",
          borderRadius: 16,
          padding: "1px 14px",
        }}
      >
        <LedReadout value={minesRemaining} />
        <button
          onClick={() => reset(level)}
          className="ms-smiley-press"
          style={{
            width: 64,
            height: 54,
            cursor: "pointer",
            lineHeight: 1,
            transition: "transform 0.06s ease-out",
          }}
          title={t("minesweeper.newGame")}
          aria-label={t("minesweeper.newGame")}
        >
          <SurveyBot status={status} />
        </button>
        <LedReadout value={Math.min(elapsed, 999)} />
      </div>

      {/* Keep the controls visible while panning large boards. */}
      <div style={{ flex: 1, minHeight: 0, overflow: "auto", display: "flex", containerType: "size" }}>
      <div
        className="inline-block shrink-0 self-start"
        style={{
          margin: "auto",
          width: "max-content",
          border: "4px solid #436f83",
          borderRadius: 10,
          background: "#668fa3",
        }}
      >
        {board.map((row, r) => (
          <div key={r} className="flex">
            {row.map((cell, c) => (
              <CellButton
                key={c}
                cell={cell}
                size={`clamp(26px, min((100cqw - 8px) / ${preset.cols}, (100cqh - 8px) / ${preset.rows}), ${cellSize}px)`}
                label={`${r + 1}, ${c + 1} · ${cell.rock ? (zh ? "山岩" : "Rock") : cell.flagged ? t("game.flag") : cell.revealed ? (cell.mine ? "✹" : cell.neighbors) : (zh ? "未探明" : "Covered")}`}
                onReveal={() => flagMode ? handleFlag(r, c) : handleReveal(r, c)}
                onFlag={() => handleFlag(r, c)}
              />
            ))}
          </div>
        ))}
      </div>

      </div>
      {/* Footer hint + best time */}
      <div className="flex items-center justify-between text-[11px] flex-shrink-0" style={{ color: "#000" }}>
        <span className="mine-desktop">{t("minesweeper.hint")}</span>
        <span className="mine-phone">{zh?"长按插旗 · 旗数相符点数字展开 · 拖动棋盘":"Hold to flag · Tap matched numbers · Drag to pan"}</span>
        {!level && best !== null && (
          <span style={{ fontWeight: 600 }}>
            {t("minesweeper.best", { n: String(best) })}
          </span>
        )}
      </div>
    </div>
  );
}

function SurveyBot({ status }: { status: Status }) {
  const accent = skins[useProgress().skin];
  return (
    <svg viewBox="0 0 72 60" width="100%" height="100%" aria-hidden="true">
      <ellipse cx="36" cy="55" rx="23" ry="4" fill="#123745" />
      <path d="M36 17V7" stroke="#bddfea" strokeWidth="4" />
      <circle cx="36" cy="6" r="5" fill={status === "lost" ? "#ff775a" : "#ffcb51"} />
      <circle cx="35" cy="4" r="1.7" fill="white" />
      <rect x="4" y="24" width="64" height="17" rx="6" fill="#f1a637" />
      <rect x="11" y="13" width="50" height="40" rx="15" fill="#8db4c7" />
      <rect x="11" y="12" width="50" height="36" rx="14" fill={accent} />
      <rect x="16" y="18" width="40" height="25" rx="10" fill="#123745" />
      <path d="M20 26Q20 21 30 21H46" stroke="#518298" strokeWidth="2" fill="none" />
      <path d={status === "lost" ? "M25 28l6 6m0-6-6 6m16-6 6 6m0-6-6 6" : status === "won" ? "M24 32q4-8 8 0m8 0q4-8 8 0" : "M28 28v5m16-5v5"}
        fill="none" stroke={status === "lost" ? "#ff9972" : "#85ffe2"} strokeWidth="3.5" strokeLinecap="round" />
      <path d="M33 36q3 3 6 0" stroke="#85ffe2" strokeWidth="2" fill="none" />
    </svg>
  );
}
function LedReadout({ value }: { value: number }) {
  const sign = value < 0 ? "-" : "";
  const abs = Math.abs(value);
  const display = sign + abs.toString().padStart(sign ? 2 : 3, "0");
  return (
    <span
      style={{
        background: "#123745",
        borderRadius: 8,
        color: "#85ffe2",
        fontFamily: "'Courier New', monospace",
        fontSize: 22,
        fontWeight: 700,
        padding: "2px 8px",
        minWidth: 64,
        textAlign: "center",
        letterSpacing: "0.05em",
        border: "1px solid #404040",
      }}
    >
      {display}
    </span>
  );
}

interface CellButtonProps {
  cell: Cell;
  size: string;
  label: string;
  onReveal: () => void;
  onFlag: () => void;
}

function CellButton({ cell, size, label, onReveal, onFlag }: CellButtonProps) {
  let content: React.ReactNode = "";
  let bg = "linear-gradient(150deg,#ecfbff,#92bfd3)";
  let color = "#000";
  let border = "1px solid #608fa8";

  if (cell.rock) {
    bg = "linear-gradient(145deg,#7698a6,#284452)";
    content = "⛰";
    color = "#c9eaf7";
  } else if (cell.revealed) {
    bg = cell.mine ? "#ff5959" : "#d3e7ec";
    border = "1px solid #808080";
    if (cell.mine) {
      content = "💣";
    } else if (cell.neighbors > 0) {
      content = cell.neighbors;
      color = NUM_COLORS[cell.neighbors] ?? "#000";
    }
  } else if (cell.flagged) {
    content = "🚩";
  }

  // Two animation hooks:
  //  - ms-cell-up   : unrevealed cells lift slightly on hover (chunky tactile feel)
  //  - ms-cell-reveal: cells that JUST became revealed flash briefly yellow
  //    before settling to gray; key change on `revealed` would restart the
  //    animation, but since the cell is the same React element, the class
  //    addition on toggle is enough — CSS animations run once per class apply.
  const press = useRef<{x:number;y:number;time:number;id:number}|null>(null);
  const handled = useRef(false);
  const className = !cell.revealed
    ? "ms-cell-up"
    : !cell.mine
      ? "ms-cell-reveal"
      : undefined;

  return (
    <button
      aria-label={label}
      aria-disabled={cell.rock}
      onKeyDown={e => {
        if (e.altKey || e.metaKey || e.ctrlKey || e.nativeEvent.isComposing) return;
        const row = e.currentTarget.parentElement;
        const cells = row?.parentElement;
        if (!row || !cells) return;
        if (e.key.toLowerCase() === "f") { e.preventDefault(); onFlag(); return; }
        const x = Array.from(row.children).indexOf(e.currentTarget);
        const y = Array.from(cells.children).indexOf(row);
        const dx = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
        const dy = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
        if (!dx && !dy) return;
        e.preventDefault();
        (cells.children[y + dy]?.children[x + dx] as HTMLButtonElement | undefined)?.focus();
      }}
      onPointerDown={e=>{
        handled.current=false;
        press.current=e.pointerType==="touch" && e.isPrimary
          ? {x:e.clientX,y:e.clientY,time:e.timeStamp,id:e.pointerId} : null;
      }}
      onPointerMove={e=>{
        const start=press.current;
        if(start && Math.hypot(e.clientX-start.x,e.clientY-start.y)>9){
          press.current=null;
          handled.current=true;
        }
      }}
      onPointerCancel={()=>{press.current=null;handled.current=true;}}
      onPointerUp={e=>{
        const start=press.current;
        press.current=null;
        if(start && start.id===e.pointerId && !handled.current && e.timeStamp-start.time>=410){
          handled.current=true;
          onFlag();
        }
      }}
      onClick={e=>{if(!handled.current || e.detail===0) onReveal();}}
      onContextMenu={e=>{
        e.preventDefault();
        if(!handled.current) onFlag();
        handled.current=true;
      }}
      className={cell.rock ? undefined : className}
      style={{
        width: size,
        height: size,
        background: bg,
        color,
        border,
        fontSize: 14,
        touchAction: "manipulation",
        borderRadius: cell.revealed ? 2 : 5,
        boxShadow: cell.revealed ? undefined : "inset 0 2px #fff9, inset 0 -3px #39658255",
        fontWeight: 700,
        padding: 0,
        lineHeight: 1,
        cursor: cell.revealed ? "default" : "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {content}
    </button>
  );
}
