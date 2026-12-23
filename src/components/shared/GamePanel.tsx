"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useSystem } from "@/contexts/SystemContext";
import { useAppMenuListener } from "@/lib/menubar/appMenu";
import { ContextMenu } from "./ContextMenu";
import { type Game, recordRound, skins, stages, takeStage, useProgress } from "@/apps/arcade/progress";

type Direction = "left" | "up" | "down" | "right";

export function DirectionPad({move,disabled}:{move:(dir:Direction)=>void; disabled:boolean}) {
  const zh = useSystem().lang === "zh";
  const directions = ["left","up","down","right"] as const;
  return <div className="direction-pad">
    {directions.map((dir,i)=><button key={dir} data-direction={dir} disabled={disabled}
      aria-label={zh ? ["向左","向上","向下","向右"][i] : dir}
      onClick={()=>move(dir)}>{["←","↑","↓","→"][i]}</button>)}
  </div>;
}

type GamePanelProps = {
  appId: Game;
  level: number;
  onLevel: (level: number) => void;
  goal: string;
  result: "won" | "lost" | null;
};

export function GamePanel({ appId, level, onLevel, goal, result }: GamePanelProps) {
  const zh = useSystem().lang === "zh";
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const { stars, skin } = useProgress();
  const labels = [zh ? "经典" : "Classic", ...stages.map(i => zh ? `第 ${i} 关` : `Stage ${i}`)];
  const last = stages.length;
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const apply = () => {
      const requested = takeStage(appId);
      if (requested != null) onLevel(requested);
    };
    apply();
    window.addEventListener("arcade:stage", apply);
    return () => window.removeEventListener("arcade:stage", apply);
  }, [appId, onLevel]);
  useLayoutEffect(() => {
    const selected = panel.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    const strip = selected?.parentElement;
    if (selected && strip) strip.scrollLeft = selected.offsetLeft - (strip.clientWidth - selected.offsetWidth) / 2;
  }, [level]);
  const outcome = useRef<HTMLDivElement>(null);
  const recorded = useRef(false);
  useLayoutEffect(() => {
    if (!result) recorded.current = false;
    const card = outcome.current;
    if (!card?.parentElement) return;
    if (!recorded.current) {
      recorded.current = true;
      recordRound(appId, level, result === "won");
    }
    const peers = Array.from(card.parentElement.children)
      .filter((node): node is HTMLElement => node instanceof HTMLElement && node !== card && !node.inert);
    peers.forEach(el => { el.inert = true; });
    card.querySelector("button")?.focus({ preventScroll: true });
    return () => peers.forEach(el => { el.inert = false; });
  }, [result, level, appId]);

  const restart = zh ? "重新开始" : "Restart";
  useAppMenuListener(appId, ({ type, payload }) => {
    if (["start","pause","resume","undo","drop","hold","flag"].includes(type)) {
      const button = panel.current?.parentElement?.querySelector<HTMLButtonElement>(`button[data-game-control="${type}"]:enabled`);
      if (button && !button.closest("[inert]")) button.click();
    }
    if (type === "restart") onLevel(level);
    if (type === "stage" && typeof payload?.level === "number" && labels[payload.level]) onLevel(payload.level);
  });

  return (
    <>
      <div ref={panel} className="stage-bar" data-level={level} onContextMenu={e => {
        e.preventDefault();
        e.stopPropagation();
        setMenu({ x: e.clientX, y: e.clientY });
      }}>
        <div style={{ position: "relative", overflowX: "auto", minWidth: "46%", scrollbarWidth: "thin" }}>
          {labels.map((label, i) => (
            <button key={i} title={label} aria-label={label} aria-pressed={level === i}
              style={{ background: level === i ? skins[skin] : undefined, flexShrink: 0 }}
              onClick={() => { if (level !== i) onLevel(i); }}>{i || label}{stars.includes(appId + i) && "★"}</button>
          ))}
        </div>
        <span>{goal}</span>
      </div>
      {menu && <ContextMenu {...menu} onClose={() => setMenu(null)} items={[
        { label: restart, action: () => onLevel(level) },
        { separator: true },
        ...labels.map((label, i) => ({ label, disabled: i === level, action: () => onLevel(i) })),
      ]} />}
      {result && level > 0 && (
        <div ref={outcome} className="stage-result" role="status">
          <div>
            <small>{labels[level]} · {goal}</small>
            <strong>{result === "lost" ? (zh ? "挑战未完成" : "Challenge missed")
              : level === last ? (zh ? "★ 终关完成" : "★ Final stage cleared") : (zh ? "★ 挑战成功" : "★ Stage cleared")}</strong>
            <button onClick={() => onLevel(level)}>{restart}</button>
            <button onClick={() => onLevel(result === "won" && level < last ? level + 1 : 0)}>
              {result === "won" && level < last ? (zh ? "下一关" : "Next stage") : labels[0]}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
