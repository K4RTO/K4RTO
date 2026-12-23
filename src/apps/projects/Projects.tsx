"use client";

import { useEffect, useState } from "react";
import { useSystem } from "@/contexts/SystemContext";
import { useWindowManager } from "@/contexts/WindowManagerContext";
import { useProcesses } from "@/contexts/ProcessContext";
import { PORTFOLIO_SOURCES } from "@/apps/vscode/portfolioSources";

type Repo = { name: string; description: string | null; stargazers_count: number; language: string | null };
const github = "https://github.com/K4RTO";

export default function Projects() {
  const zh = useSystem().lang === "zh";
  const { launch: start } = useProcesses();
  const { state, dispatch } = useWindowManager();
  function launch(app:string) {
    const id = start(app);
    if (id && state.windows.get(id)?.status === "minimized") dispatch({type:"RESTORE_WINDOW", id});
  }
  const [active, setActive] = useState(0);
  const [repos, setRepos] = useState<Repo[] | null>(null);
  const cases = [
    { app: "finder", title: zh ? "桌面与窗口" : "Desktop windows", source: "WindowManagerContext.tsx",
      story: zh ? "多个窗口共享焦点和层叠顺序。试着打开两个访达窗口，再轮流选中它们。" : "Windows share focus and stacking order. Open two Finder windows and alternate between them.",
      flow: ["Finder", "WindowManager", "React"] },
    { app: "safari", title: zh ? "网页阅读" : "Web reader", source: "Browser.tsx",
      story: zh ? "Safari 将地址解析与页面展示分开。输入网址，观察标签与浏览历史的变化。" : "Safari separates address handling from page rendering. Enter a URL and watch the tab and navigation history change.",
      flow: ["URL", "Browser.tsx", "iframe"] },
    { app: "vscode", title: zh ? "源码浏览" : "Source explorer", source: "shiki.ts",
      story: zh ? "编辑器按需加载语法高亮。打开源码文件，比较 Markdown 与 TypeScript 的着色。" : "The editor loads syntax highlighting on demand. Compare Markdown and TypeScript in the source viewer.",
      flow: ["Source", "Shiki", "HTML"] },
  ];
  const item = cases[active];
  const source = PORTFOLIO_SOURCES.find(s => s.name === item.source);
  useEffect(() => {
    const controller = new AbortController();
    fetch("https://api.github.com/users/K4RTO/repos?sort=updated&per_page=12", {
      credentials: "omit", referrerPolicy: "no-referrer", signal: controller.signal,
    }).then(response => response.ok ? response.json() : []).then(data => {
      setRepos(Array.isArray(data) ? data.filter(r => r?.private === false && /^[\w.-]+$/.test(r.name)) : []);
    }).catch(() => { if (!controller.signal.aborted) setRepos([]); });
    return () => controller.abort();
  }, []);

  return <section className="case-study h-full overflow-auto bg-[#11131b] text-zinc-100 p-5 text-sm">
    <div className="studio-cover"/>
    <header className="flex justify-between text-xs tracking-widest text-sky-300 mb-4">
      <span>K4RTO / {zh ? "项目案例" : "CASE STUDIES"}</span>
      <a target="_blank" rel="noopener noreferrer" href={github}>GitHub ↗</a>
    </header>
    <h1 className="text-3xl font-bold">Desktop OS</h1>
    <p className="mt-2">{zh ? "浏览器里的个人桌面" : "A browser-based workspace."}</p>
    <div className="case-stats">
      <span><b>23</b> {zh?"应用":"Apps"}</span>
      <button onClick={()=>launch("arcade")}><b>40</b> {zh?"关卡":"Levels"} ↗</button>
    </div>
    <nav className="flex flex-wrap gap-2">{cases.map((project,i) =>
      <button aria-pressed={active===i} className={`px-3 py-2 rounded-lg ${active === i ? "bg-white text-black" : "bg-white/5"}`} key={project.app} onClick={() => setActive(i)}>{project.title}</button>)}</nav>
    <article className="my-4 rounded-2xl p-5 bg-gradient-to-br from-indigo-900 to-slate-900">
      <h2 className="font-semibold text-2xl">K4RTO · {item.title}</h2>
      <p className="mt-2 text-indigo-100">{item.story}</p>
      <div className="flex items-center flex-wrap gap-3 my-5 font-mono text-xs">{item.flow.map((node,i) =>
        <span key={node}>{i > 0 && "→　"}<span className="inline-block rounded-md px-3 py-2 border border-white/20">{node}</span></span>)}</div>
      <button data-command="demo" className="rounded-full bg-sky-300 text-slate-900 px-4 py-2" onClick={() => launch(item.app)}>{zh ? "运行演示" : "Launch demo"} ↗</button>
      {source && <details className="mt-4 text-xs"><summary className="cursor-pointer">{zh ? "源码节选" : "Source excerpt"} · {item.source}</summary>
        <pre className="mt-2 p-3 max-h-64 overflow-auto select-text bg-black/30 rounded-lg">{source.code}</pre></details>}
    </article>
    <h3 className="mb-3 font-semibold">{zh ? "最近更新的公开仓库" : "Recently updated public repositories"}</h3>
    {!repos ? <p>{zh ? "加载中…" : "Loading…"}</p> : !repos.length ?
      <a href={github + "?tab=repositories"} target="_blank" rel="noopener noreferrer">{zh ? "暂无数据，前往 GitHub" : "No data available. Visit GitHub"} ↗</a> :
      <div className="grid gap-3" style={{gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))"}}>
        {repos.map(repo => <a key={repo.name} href={github + "/" + repo.name} target="_blank" rel="noopener noreferrer" className="rounded-xl p-4 bg-white/5 hover:bg-white/10 break-words">
          <strong className="text-sky-300">{repo.name} ↗</strong>
          <p className="text-xs my-2 text-zinc-300">{repo.description}</p>
          <small>{repo.language}　☆ {repo.stargazers_count}</small>
        </a>)}
      </div>}
  </section>;
}
