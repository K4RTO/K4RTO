"use client";

import { useState } from "react";
import { PORTFOLIO_SOURCES } from "@/apps/vscode/portfolioSources";
import { matchWeight, pack, schedule } from "./cases";
import s from "./Projects.module.css";

type Props = { id:string; zh:boolean; launch:(id:string)=>void };

export default function ProjectDemo({id,zh,launch}: Props) {
  const t = (cn:string,en:string) => zh ? cn : en;
  const [choice,setChoice] = useState(0);
  const [count,setCount] = useState(6);
  const [checks,setChecks] = useState([true,true,false]);
  const options = (labels:string[]) => <div className={s.options}>
    {labels.map((label,i) => <button key={i} aria-pressed={choice===i} onClick={()=>setChoice(i)}>{label}</button>)}
  </div>;
  const result = (pass:boolean,text:string) => <p role="status" className={s.result} data-pass={pass}>
    <b aria-hidden>{pass ? "✓" : "!"}</b>{text}
  </p>;

  if (id==="desktop") {
    const demos = [
      ["Finder","finder","WindowManagerContext.tsx",t("连续打开两个访达窗口，交替点选标题栏，观察焦点和层叠顺序。","Open two Finder windows, then alternate between their title bars to see which window comes forward.")],
      ["Safari","safari","Browser.tsx",t("输入网址，切换标签并检查浏览历史。","Enter a URL, switch tabs and inspect the browsing history.")],
      ["Code","vscode","shiki.ts",t("在代码浏览器中对比 Markdown 与 TypeScript 的语法高亮。","Compare syntax highlighting in Markdown and TypeScript files.")],
    ];
    const [name,app,file,description] = demos[choice];
    const source = PORTFOLIO_SOURCES.find(entry => entry.name===file);
    return <>
      {options(demos.map(d=>d[0]))}
      <p>{description}</p>
      <div className={s.options}>
        <button className={s.primary} onClick={()=>launch(app)}>{t("打开","Open")} {name} ↗</button>
        <button onClick={()=>launch("arcade")}>Arcade · {t("40 关","40 levels")} ↗</button>
      </div>
      {source && <details className={s.source} key={file}>
        <summary>{t("源码节选","Source excerpt")} · {file}</summary>
        <pre>{source.code}</pre>
      </details>}
    </>;
  }
  if (id==="aura") {
    const labels = zh ? ["读取订单","核对库存","检查运输规则","汇总"] : ["Read order","Check inventory","Check shipping rules","Merge"];
    const rounds = schedule(choice+1);
    return <>
      <p>{t("库存和运输规则都依赖订单，汇总必须等两项检查完成。调整并发数，比较执行轮次。","Both checks need the order. The final report needs both checks. Change the worker limit to compare execution rounds.")}</p>
      {options([t("单路执行","1 worker"),t("双路并行","2 workers")])}
      <div className={s.rounds}>{rounds.map((batch,i)=>
        <div key={i}><small>0{i+1}</small>{batch.map(n=><span key={n}>{labels[n]}</span>)}</div>)}</div>
      {result(true,t(`4 个节点，${rounds.length} 轮完成。每个节点按一轮计算。`,`4 tasks in ${rounds.length} rounds, assuming one round per task.`))}
    </>;
  }
  if (id==="echinos") {
    const cases = [7,8,9];
    return <>
      <p>{t("库存刚好够时也应允许发运。应用补丁，检查边界用例。","A shipment should pass when stock exactly meets demand. Apply the patch and check the boundary case.")}</p>
      {options([t("原始代码","Original"),t("应用补丁","Apply patch")])}
      <pre className={s.patch}>stock.ts{"\n"}<del>− return stock &gt; requested</del>{choice===1 && <ins>{"\n"}+ return stock &gt;= requested</ins>}</pre>
      <div className={s.rows}>{cases.map(n=>{
        const actual=choice===1 ? n>=8 : n>8;
        return <div key={n}><span>{t("库存","Stock")} {n} / {t("需求","Demand")} 8</span><b>{actual ? t("可发运","Ship") : t("暂缓","Hold")}</b></div>;
      })}</div>
      {result(!!choice,choice ? t("3 / 3 通过，库存相等时可发运。","3 / 3 passed. Equal stock now ships.") : t("2 / 3 通过，库存相等时误拦截。","2 / 3 passed. Equal stock was blocked."))}
    </>;
  }
  if (id==="edge") {
    const labels = zh ? ["服务已启动","执行节点身份一致","任务租约有效"] : ["Service running","Node identity matches","Task lease valid"];
    const blocked = checks.indexOf(false);
    return <>
      <p>{t("模拟一次任务回传。切换检查项，观察哪些条件会阻止接收。","Simulate a job reporting back. Toggle the checks to see which condition blocks acceptance.")}</p>
      <div className={s.rows}>{labels.map((label,i)=><label key={i}>{label}
        <input type="checkbox" checked={checks[i]} onChange={()=>setChecks(checks.map((old,j)=>i===j ? !old : old))}/>
      </label>)}</div>
      {result(blocked===-1,blocked===-1 ? t("模拟结果已接收。","Sample result accepted.") :
        [t("服务不可用，等待恢复。","Service unavailable. Wait for recovery."),t("节点不匹配，拒绝回传。","Rejected because the node differs."),t("租约过期，保留原有结果。","Lease expired. Previous result retained.")][blocked])}
    </>;
  }
  if (id==="docs") {
    const rows = [[{qty:8,kg:16}],[{qty:8,kg:16},{qty:8,kg:17}],[{qty:7,kg:14}]][choice];
    const weight = matchWeight(rows);
    return <>
      <p>{t("发票料号 P-08，共 8 件。下方是同料号的装箱单明细。只有数量匹配且记录唯一时才回填净重。","Invoice P-08 requests 8 units. Only one packing row for this item may match the quantity before a weight is filled in.")}</p>
      {options(zh ? ["唯一匹配","重复明细","数量不符"] : ["Unique","Duplicate","Mismatch"])}
      <div className={s.rows}>{rows.map((row,i)=><div key={i}><span>P-08 · {t("箱","Box")} 0{i+1}</span><span>{row.qty} {t("件","units")}</span><b>{row.kg} kg</b></div>)}</div>
      {result(weight!==null,weight===null ? t("转人工复核，净重保持空白。","Review required. Net weight left blank.") : t(`已回填净重 ${weight} kg。`,`Filled net weight of ${weight} kg.`))}
    </>;
  }
  const boxes=pack(count,!!choice);
  return <>
    <p>{t("在 9 × 4 的示例底板上摆放 2 × 3 的箱子。仅演示单层旋转，不计算载重或堆叠。","Place 2 × 3 crates on a 9 × 4 floor. This single-layer example omits payload and stacking constraints.")}</p>
    <div className={s.options}>
      {options([t("原方向","Original"),t("旋转 90°","Rotate 90°")])}
      <label>{t("箱数","Crates")} <select value={count} onChange={e=>setCount(Number(e.target.value))}>
        {[3,4,5,6,7].map(n=><option key={n}>{n}</option>)}
      </select></label>
    </div>
    <svg className={s.load} viewBox="0 0 270 120" aria-hidden>
      {boxes.map(({x,y,w,h},i)=><g key={i}>
        <rect x={x*30+2} y={y*30+2} width={w*30-4} height={h*30-4} rx="5" fill="var(--accent-case)" />
        <text x={(x+w/2)*30} y={(y+h/2)*30+4} textAnchor="middle" fill="white" fontSize="12">0{i+1}</text>
      </g>)}
    </svg>
    {result(count===boxes.length,t(`装入 ${boxes.length}/${count} 箱，底板利用率 ${Math.round(boxes.length/6*100)}%。`,`Loaded ${boxes.length}/${count} crates. Floor usage ${Math.round(boxes.length/6*100)}%.`))}
  </>;
}
