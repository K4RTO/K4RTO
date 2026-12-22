"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { useSystem } from "@/contexts/SystemContext";
import { useAppMenuListener } from "@/lib/menubar/appMenu";
import { ContextMenu } from "./ContextMenu";

type GamePanelProps = {
  appId: string;
  level: number;
  onLevel: (level: number) => void;
  goal: string;
  result: "won" | "lost" | null;
};

export function GamePanel({ appId, level, onLevel, goal, result }: GamePanelProps) {
  const zh = useSystem().lang === "zh";
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const labels = zh ? ["经典", "第 1 关", "第 2 关", "第 3 关"] : ["Classic", "Stage 1", "Stage 2", "Stage 3"];
  const outcome = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const card = outcome.current;
    if (!card?.parentElement) return;
    const peers = Array.from(card.parentElement.children)
      .filter((node): node is HTMLElement => node instanceof HTMLElement && node !== card && !node.inert);
    peers.forEach(el => { el.inert = true; });
    card.querySelector("button")?.focus({ preventScroll: true });
    return () => peers.forEach(el => { el.inert = false; });
  }, [result, level]);

  const panel = useRef<HTMLDivElement>(null);
  const restart = zh ? "重新开始" : "Restart";
  useAppMenuListener(appId, ({ type, payload }) => {
    if (["start","pause","resume","undo","drop","flag"].includes(type)) {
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
        <div>
          {labels.map((label, i) => (
            <button key={i} title={label} aria-label={label} aria-pressed={level === i}
              onClick={() => { if (level !== i) onLevel(i); }}>{i || label}</button>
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
              : level === 3 ? (zh ? "终关完成" : "Final stage cleared") : (zh ? "挑战成功" : "Stage cleared")}</strong>
            <button onClick={() => onLevel(level)}>{restart}</button>
            <button onClick={() => onLevel(result === "won" && level < 3 ? level + 1 : 0)}>
              {result === "won" && level < 3 ? (zh ? "下一关" : "Next stage") : labels[0]}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
