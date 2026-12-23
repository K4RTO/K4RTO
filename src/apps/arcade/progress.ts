import { useSyncExternalStore } from "react";

export const games = ["snake", "minesweeper", "game2048", "tetris"] as const;
export type Game = typeof games[number];
export const stages = Array.from({ length: 10 }, (_, i) => i + 1);
export const skins = ["#80e3c4", "#ffb888", "#c3b0ff"] as const;
type Round = { game: Game; level: number; won: boolean; time: number };
type Progress = { stars: string[]; history: Round[]; skin: number; daily: number };
const key = "portfolio.arcade.v1";
const initial: Progress = { stars: [], history: [], skin: 0, daily: -1 };
let progress: Progress | undefined;
const listeners = new Set<() => void>();

function read() {
  if (progress) return progress;
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? "null");
    if (Array.isArray(data?.stars) && Array.isArray(data.history) && Number.isInteger(data.skin) && skins[data.skin]) {
      progress = {
        stars: data.stars.filter((s: unknown) => typeof s === "string"),
        history: data.history.filter((r: Round) => games.includes(r?.game) && stages.includes(r.level)),
        daily: data.daily,
        skin: data.skin,
      };
    }
  } catch { /* Private browsing can disable storage. */ }
  return progress ??= initial;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useProgress() {
  return useSyncExternalStore(subscribe, read, () => initial);
}

function save(change: Partial<Progress>) {
  progress = { ...read(), ...change };
  try { localStorage.setItem(key, JSON.stringify(progress)); } catch { /* Keep session progress. */ }
  listeners.forEach(listener => listener());
}

export function chooseSkin(skin: number) { save({ skin }); }

export function dailyChallenge(date = new Date()) {
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
  return { day, game: games[day % games.length], level: stages[Math.floor(day / games.length) % stages.length] };
}

export function recordRound(game: Game, level: number, won: boolean) {
  const { stars, history, daily } = read();
  const today = dailyChallenge();
  save({
    stars: won ? [...new Set([...stars, game + level])] : stars,
    history: [{ game, level, won, time: Date.now() }, ...history].slice(0, 20),
    daily: won && today.game === game && today.level === level ? today.day : daily,
  });
  if (won) window.dispatchEvent(new Event("os:chime"));
}

// Games are single-instance. Keep a request until the lazy window mounts.
const pending = new Map<Game, number>();
export function requestStage(game: Game, level: number) {
  pending.set(game, level);
  window.dispatchEvent(new Event("arcade:stage"));
}
export function takeStage(game: Game) {
  const level = pending.get(game);
  pending.delete(game);
  return level;
}
