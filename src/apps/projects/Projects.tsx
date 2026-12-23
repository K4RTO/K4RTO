"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useSystem } from "@/contexts/SystemContext";
import { useWindowManager } from "@/contexts/WindowManagerContext";
import { useProcesses } from "@/contexts/ProcessContext";
import { projects } from "./cases";
import ProjectDemo from "./ProjectDemo";
import s from "./Projects.module.css";

const github = "https://github.com/K4RTO";
type Repo = { name:string; description:string | null; stargazers_count:number; language:string | null };
const icons: Record<string,string> = {
  desktop:"M3 4h18v13H3z M8 21h8 M12 17v4 M3 8h18",
  aura:"M9 5a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M2 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M16 18a3 3 0 1 0 6 0a3 3 0 1 0-6 0 M10.5 8L6.5 15 M13.5 8l4 7 M8 18h8",
  echinos:"M7 6l-5 6 5 6 M17 6l5 6-5 6 M14 3l-4 18",
  edge:"M3 4h18v6H3z M3 14h18v6H3z M7 7h.1 M7 17h.1",
  docs:"M5 2h10l4 4v16H5z M14 2v5h5 M9 11h6 M9 15h6 M9 19h3",
  tms:"M12 2l10 5v10l-10 5-10-5V7z M2 7l10 5 10-5 M12 12v10 M7 4.5l10 5",
};

function Icon({id}:{id:string}) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={icons[id]}/></svg>;
}

function Artwork({id}:{id:string}) {
  if (id==="desktop") return null;
  return <svg viewBox="0 0 260 200" className={s.art} aria-hidden>
    {[104,88,72].map(r=><ellipse key={r} cx="139" cy="114" rx={r*1.2} ry={r*.64} fill="none" stroke="#ffffff40" strokeDasharray="3 5"/>)}
    <path d="M0 122L95 65M65 202l173-102M257 154L96 60M30 93l172 101" stroke="#ffffff52" fill="none"/>
    {[[52,91],[201,122],[76,162],[223,134]].map(([x,y])=><circle key={x} cx={x} cy={y} r="3" fill="white"/>)}
    {[40,20,0].map(y=><g key={y} transform={`translate(0 ${y})`}>
      <path d="M65 80v9q0 5 8 9l58 34q9 5 18 0l58-34q8-4 8-9v-9" fill="#112153" fillOpacity=".28" stroke="#ffffff66"/>
      <path d="M73 71l58-34q9-5 18 0l58 34q16 9 0 18l-58 34q-9 5-18 0L73 89q-16-9 0-18Z"
        fill={y ? "#e2f2ff" : "white"} fillOpacity={y ? ".32" : ".94"} stroke="white"/>
    </g>)}
    <path d={icons[id]} transform="translate(140 80) scale(1 .65) rotate(-28) scale(3) translate(-12 -12)" stroke="var(--accent-case)" strokeLinecap="round" strokeLinejoin="round" fill="none" strokeWidth="1.8"/>
  </svg>;
}

function Repositories({zh}:{zh:boolean}) {
  const [repos, setRepos] = useState<Repo[] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const timeout=window.setTimeout(()=>{controller.abort();setRepos([]);},8000);
    fetch("https://api.github.com/users/K4RTO/repos?sort=updated&per_page=12", {
      credentials:"omit",referrerPolicy:"no-referrer",signal:controller.signal,
    }).then(response=>response.ok ? response.json() : []).then(data=>{
      if (!controller.signal.aborted) setRepos(Array.isArray(data) ? data.filter(r=>r?.private===false && /^[\w.-]+$/.test(r.name)) : []);
    }).catch(()=>{ if (!controller.signal.aborted) setRepos([]); }).finally(()=>clearTimeout(timeout));
    return ()=>{clearTimeout(timeout);controller.abort();};
  },[]);
  return <>
    <h1>{zh?"公开仓库":"Public repositories"}</h1>
    <a href={github+"?tab=repositories"} target="_blank" rel="noopener noreferrer">GitHub · K4RTO ↗</a>
    {!repos ? <p>{zh?"加载中…":"Loading…"}</p> : !repos.length ?
      <p>{zh?"暂时无法获取仓库，请使用上方链接。":"Repositories unavailable. Use the link above."}</p> :
      <div className={s.repos}>{repos.map(repo=><a key={repo.name} href={github+"/"+repo.name} target="_blank" rel="noopener noreferrer">
        <b>{repo.name} ↗</b><p>{repo.description}</p><small>{repo.language}　☆ {repo.stargazers_count}</small>
      </a>)}</div>}
  </>;
}

export default function Projects() {
  const zh=useSystem().lang==="zh";
  const t=(cn:string,en:string)=>zh ? cn : en;
  const {launch:start}=useProcesses();
  const {state,dispatch}=useWindowManager();
  function launch(app:string) {
    const id=start(app);
    if(id && state.windows.get(id)?.status==="minimized") dispatch({type:"RESTORE_WINDOW",id});
  }
  const list=projects(zh);
  const [active,setActive]=useState(0);
  const [page,setPage]=useState(0);
  const [tab,setTab]=useState(0);
  const [node,setNode]=useState(0);
  const main=useRef<HTMLDivElement>(null);
  const project=list[active];
  const tabs=zh ? ["项目概览","技术架构","交互演示"] : ["Overview","Architecture","Demo"];
  const pages=zh ? ["项目","经历","GitHub"] : ["Work","Timeline","GitHub"];
  function select(i:number) {
    setActive(i);setPage(0);setTab(0);setNode(0);
  }
  useEffect(()=>{ main.current?.scrollTo(0,0); },[page,active,tab]);
  const history=[
    ["2025.04 – "+t("至今","Present"),t("海晨股份","Hichains"),t("机器学习 / AI 研究员","Machine Learning / AI Researcher"),
      t("开发多智能体平台与编程助手，将文档识别、任务编排和装载规划应用于企业场景。","Developed multi-agent and coding tools, with applications in document processing, workflow orchestration and load planning.")],
    ["2023.02 – 2024.11",t("澳大利亚国立大学","Australian National University"),t("计算机硕士 · 机器学习","Master of Computing · Machine Learning"),
      t("课程涵盖计算机视觉、计算机图形学、游戏开发、统计机器学习与高级算法。","Studied computer vision, graphics, game development, statistical machine learning and advanced algorithms.")],
    [t("本科","Undergraduate"),t("东华大学","Donghua University"),t("功能材料学士","Bachelor’s degree · Functional Materials")],
  ];

  return <section className={s.root} style={{"--accent-case":page ? "#345cba" : project.color} as CSSProperties}>
    <header className={s.top}>
      <b>K4RTO</b>
      <nav aria-label={t("作品集","Portfolio")}>{pages.map((name,i)=>
        <button key={i} aria-pressed={page===i} onClick={()=>setPage(i)}>{name}</button>)}</nav>
    </header>
    <div className={s.body}>
      <aside className={s.sidebar}>
        <small>{t("精选项目","Selected work")}</small>
        {list.map((p,i)=><button key={p.id} aria-pressed={!page && i===active} onClick={()=>select(i)}>
          <span style={{background:p.color}}><Icon id={p.id}/></span>{p.title}
        </button>)}
        <a href={github} target="_blank" rel="noopener noreferrer">@K4RTO ↗</a>
      </aside>
      <div className={s.main} ref={main}>
        {page===2 ? <Repositories zh={zh}/> : page===1 ? <>
          <h1>{t("个人经历","Experience & education")}</h1>
          <div className={s.timeline}>{history.map(([date,place,role,summary],i)=><article key={i}>
            <small>{date}</small><h2>{place}</h2><b>{role}</b>{summary && <p>{summary}</p>}
            {!i && <div className={s.options}>{list.slice(1).map((p,j)=><button key={p.id} onClick={()=>select(j+1)}>{p.title} ↗</button>)}</div>}
          </article>)}</div>
        </> : <>
          <select className={s.picker} aria-label={t("切换项目","Choose project")} value={active} onChange={e=>select(Number(e.target.value))}>
            {list.map((p,i)=><option key={p.id} value={i}>{p.title}</option>)}
          </select>
          <div className={s.hero} data-project={project.id}>
            <Artwork id={project.id}/>
            <div>
              <small>{project.field}</small>
              <h1>{project.title}</h1>
              <p>{project.intro}</p>
            </div>
          </div>
          <nav className={s.tabs} aria-label={t("案例详情","Case study")}>{tabs.map((name,i)=>
            <button key={i} aria-pressed={tab===i} data-command={i===2 ? "demo" : undefined} onClick={()=>setTab(i)}>{name}</button>)}
          </nav>
          <article key={project.id+"-"+tab} className={s.content}>
            {tab===0 ? <>
              <p>{project.brief}</p>
              <h2>{t("我的工作","My contribution")}</h2>
              <ul>{project.work.map((line,i)=><li key={i}>{line}</li>)}</ul>
              <div className={s.chips}>{project.stack.map(tag=><span key={tag}>{tag}</span>)}</div>
              {active===0 && <button className={s.primary} onClick={()=>launch("arcade")}>{t("23 个应用 · 体验 40 个游戏关卡","23 apps · Play 40 arcade levels")} ↗</button>}
            </> : tab===1 ? <>
              <h2>{t("选择环节，查看数据流转","Explore the data flow")}</h2>
              <div className={s.flow}>{project.nodes.map(([label],i)=>
                <button key={i} onClick={()=>setNode(i)} aria-pressed={i===node}><small>0{i+1}</small>{label}</button>)}
              </div>
              <div aria-live="polite" className={s.detail}><b>{project.nodes[node][0]}</b><p>{project.nodes[node][1]}</p></div>
            </> : <>
              <small className={s.caption}>{active===0 ? t("站内应用","Live apps") : t("本地模拟 · 示例数据","Local simulation · Sample data")}</small>
              <ProjectDemo id={project.id} zh={zh} launch={launch}/>
            </>}
          </article>
        </>}
      </div>
    </div>
  </section>;
}
