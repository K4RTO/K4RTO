"use client";

import { useEffect, useState } from "react";
import { useProcesses } from "@/contexts/ProcessContext";
import { useSystem } from "@/contexts/SystemContext";
import { useWindowManager } from "@/contexts/WindowManagerContext";
import { chooseSkin, dailyChallenge, type Game, games, requestStage, skins, stages, useProgress } from "./progress";

export default function Arcade() {
  const zh = useSystem().lang === "zh";
  const { launch } = useProcesses();
  const { state, dispatch } = useWindowManager();
  const { stars, skin, history, daily } = useProgress();
  const [today, setToday] = useState(dailyChallenge);
  useEffect(() => {
    const id = setInterval(() => setToday(dailyChallenge()), 30000);
    return () => clearInterval(id);
  }, []);
  const accent = skins[skin];
  const names = {
    snake: zh ? "贪吃蛇" : "Snake", minesweeper: zh ? "扫雷" : "Minesweeper",
    game2048: "2048", tetris: zh ? "俄罗斯方块" : "Tetris",
  };
  const tips = {
    snake: zh ? "避开岩石，寻找金果" : "Dodge rocks and collect gold fruit",
    minesweeper: zh ? "探明安全格，绕过山岩" : "Survey safe ground around the rocks",
    game2048: zh ? "限步合成，连续合并最高五倍得分" : "Beat the move limit · chain merges for up to 5×",
    tetris: zh ? "消除整行，按 C 暂存方块" : "Clear lines · press C to hold a piece",
  };
  function play(game: Game, level: number) {
    const id = launch(game);
    if (!id) return;
    if (state.windows.get(id)?.status === "minimized") dispatch({ type: "RESTORE_WINDOW", id });
    requestStage(game, level);
  }
  const stageName = (level: number) => zh ? `第 ${level} 关` : `Stage ${level}`;
  const awards = [
    [stars.length > 0, zh ? "初次通关" : "First clear"],
    [daily === today.day, zh ? "今日之星" : "Daily star"],
    [games.every(game => stars.some(s => s.startsWith(game))), zh ? "全能玩家" : "All-rounder"],
    [stars.length === 40, zh ? "满星大师" : "All stars"],
  ] as const;
  return (
    <div className="h-full overflow-auto text-white text-sm" style={{ background: "radial-gradient(ellipse at top right,#39355b,transparent 65%),#151628", padding: 18 }}>
      <header className="flex items-center gap-3 flex-wrap">
        <svg width="66" height="60" viewBox="0 0 66 60" aria-hidden="true">
          <path d="M14 23L8 7L25 14Q34 11 43 14L58 7L53 23Q67 51 33 52Q0 51 14 23" fill={accent}/>
          <rect x="15" y="23" width="36" height="20" rx="9" fill="#161b31"/>
          <path d="M24 30v5m18-5v5m-12 1q3 4 6 0" stroke="white" strokeWidth="3" strokeLinecap="round" fill="none"/>
          <path d="M55 39l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="#ffda77"/>
        </svg>
        <h1 className="text-2xl font-bold grow">{zh ? "街机大厅" : "Arcade"} <small className="text-sm text-amber-200">★ {stars.length}/40</small></h1>
        <div className="flex items-center gap-2">
          {zh ? "皮肤" : "Skin"}
          {skins.map((color, i) => (
            <button key={color} aria-pressed={i === skin} aria-label={(zh ? ["薄荷","蜜桃","紫藤"] : ["Mint","Peach","Lilac"])[i]}
              className="rounded-full w-7 h-7 text-slate-900" style={{ background: color }} onClick={() => chooseSkin(i)}>{skin === i && "✓"}</button>
          ))}
        </div>
      </header>
      <button data-command="daily" className="mt-3 flex flex-wrap justify-between gap-2 w-full rounded-xl p-3 text-slate-900 font-bold" style={{background: accent}} onClick={() => play(today.game, today.level)}>
        <span>{daily === today.day ? "✓ " : "✦ "}{zh ? "每日挑战" : "Daily challenge"}</span>
        <span>{names[today.game]} · {stageName(today.level)} →</span>
      </button>
      <p className="text-xs my-3 text-slate-300">{zh ? "点选关卡会重新开局。每关首次通关获得一星。" : "Selecting a stage starts a new round. Earn one star per cleared stage."}</p>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,260px),1fr))" }}>
        {games.map((game, index) => (
          <section key={game} className="rounded-2xl bg-white/8 p-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-base"><span style={{color:accent}}>{["◒","⚑","◆","▦"][index]}</span> {names[game]}</h2>
              <button className="text-xs rounded-full px-3 py-1 bg-white/10 hover:bg-white/20" onClick={() => play(game, 0)}>{zh ? "经典" : "Classic"} ↗</button>
            </div>
            <p className="text-xs text-slate-300 my-2">{tips[game]}</p>
            <div className="grid grid-cols-5 gap-1.5">
              {stages.map(level => {
                const cleared = stars.includes(game + level);
                return <button key={level} onClick={() => play(game, level)} title={names[game] + " · " + stageName(level)}
                  className="py-2 rounded-lg bg-black/25 hover:bg-white/20 font-semibold tabular-nums" style={{color: cleared ? "#ffdf86" : undefined}}>
                  {level}{cleared && "★"}
                </button>;
              })}
            </div>
          </section>
        ))}
      </div>
      <h2 className="font-semibold mt-4">{zh ? "成就" : "Awards"}</h2>
      <div className="flex flex-wrap gap-2 mt-2">{awards.map(([earned, title]) => (
        <span key={title} className="rounded-full bg-white/10 py-1 px-3 text-xs" style={{color: earned ? accent : "#bbbccf"}}>{earned ? "★" : "☆"} {title}</span>
      ))}</div>
      <h2 className="font-semibold mt-4 mb-1">{zh ? "最近挑战 · 本机" : "Recent rounds · This device"}</h2>
      {!history.length && <p className="text-slate-300 text-xs">{zh ? "还没有挑战记录" : "No rounds yet"}</p>}
      {history.map(({game, level, won, time}, i) => (
        <button key={i} className="flex w-full justify-between flex-wrap gap-1 py-2 text-xs hover:bg-white/10" onClick={() => play(game, level)}>
          <span>{won ? "★" : "×"} {names[game]} · {stageName(level)}</span>
          <time className="text-slate-300">{new Date(time).toLocaleString(zh ? "zh-CN" : "en-US")}</time>
        </button>
      ))}
    </div>
  );
}
