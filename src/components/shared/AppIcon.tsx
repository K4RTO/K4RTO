"use client";

import { dockAppItems } from "@/components/dock/Dock";

const icons = new Map(dockAppItems.map(item => [item.appId, item.svgIcon]));

export function AppIcon({ id, size = 20 }: { id: string; size?: number }) {
  const icon = icons.get(id);
  if (!icon) return null;
  return (
    <span className="inline-flex shrink-0 align-middle" aria-hidden style={{ width: size, height: size }}>
      {icon}
    </span>
  );
}

const strokes = {
  back: "M15 5l-7 7 7 7",
  forward: "M9 5l7 7-7 7",
  new: "M12 5v14M5 12h14",
  open: "M3 19V5h7l2 3h8v3M3 19l3-8h16l-3 8Z",
  save: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  restart: "M4 10a8 8 0 1 1 1 7M4 4v6h6",
  note: "M14 4H4v16h16V10M10 14l1-4 8-8 3 3-8 8Z",
  folder: "M3 6h7l2 2h9v11H3Z",
  terminal: "M4 6l6 6-6 6m9 0h7",
};

export function ToolIcon({ name }: { name: keyof typeof strokes }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0">
      <path d={strokes[name]} />
    </svg>
  );
}
