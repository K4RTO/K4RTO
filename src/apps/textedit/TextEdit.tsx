"use client";

import { ToolIcon } from "@/components/shared/AppIcon";

import { useEffect, useState, useRef, useCallback } from "react";
import type { AppComponentProps } from "@/apps/registry";
import { useFileSystemOptional } from "@/contexts/FileSystemContext";
import { useSystem, useT } from "@/contexts/SystemContext";
import { useAppMenuListener } from "@/lib/menubar/appMenu";

const DOCS = "/Users/guest/Documents";

function wordCount(t: string) { return t.trim() ? t.trim().split(/\s+/).length : 0; }

function writable(file: import("@/lib/filesystem/types").FsEntry | null) {
  const m = file?.metadata;
  return file?.type === "file" && file.path.startsWith("/Users/guest/") && !file.path.includes("/.Trash/") &&
    !m?.readonly && !m?.system && !m?.hidden && !m?.bundleId && m?.kind !== "Application" &&
    !file.content.startsWith("__public:") && /\.(txt|md|json|js|jsx|ts|tsx|css|html|csv)$/i.test(file.name);
}

export default function TextEdit({ meta, windowId }: AppComponentProps) {
  const zh = useSystem().lang === "zh";
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const discard = () => !modified || window.confirm(zh ? "放弃未保存的更改？" : "Discard unsaved changes?");
  const pathRef = useRef("");
  const fs = useFileSystemOptional();
  const t = useT();
  const [content, setContent] = useState("");
  const [filename, setFilename] = useState<string | null>(null);
  const [modified, setModified] = useState(false);
  const [fontSize, setFontSize] = useState(14);
  const [bold, setBold] = useState(false);
  const [italic, setItalic] = useState(false);
  const [underline, setUnderline] = useState(false);
  const [wrap, setWrap] = useState(true);
  const [showOpen, setShowOpen] = useState(false);
  const [openFiles, setOpenFiles] = useState<{ path: string; name: string }[]>([]);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const openedMetaPath = useRef<string | null>(null);

  const dim = { color: "rgba(255,255,255,0.66)" } as React.CSSProperties;
  const normal = { color: "rgba(255,255,255,0.85)" } as React.CSSProperties;

  function handleNew() {
    if (!discard()) return;
    pathRef.current = "";
    setContent(""); setFilename(null); setModified(false); setShowOpen(false);
  }

  function findNext(backward = false) {
    const ta = taRef.current;
    if (!ta || !query) return;
    const text = content.toLowerCase(), term = query.toLowerCase();
    let start = backward ? text.lastIndexOf(term, ta.selectionStart > 0 ? ta.selectionStart - 1 : text.length) : text.indexOf(term, ta.selectionEnd);
    if (start < 0) start = backward ? text.lastIndexOf(term) : text.indexOf(term);
    if (start < 0) return;
    ta.focus();
    ta.setSelectionRange(start, start + query.length);
    ta.scrollTop = content.slice(0, start).split("\n").length * fontSize * 1.6 - ta.clientHeight / 2;
  }

  const handleSave = useCallback(() => {
    if (!fs) { alert("File system not available."); return; }
    const original = pathRef.current && fs.getEntry(pathRef.current);
    let name = original && writable(original) ? filename : null;
    if (!name) {
      const p = window.prompt(zh ? "文件名" : "Filename", t("textedit.defaultFilename"));
      if (!p?.trim()) return;
      name = p.trim();
      if (name.includes("/") || name === "." || name === "..") return alert(zh ? "文件名无效" : "Invalid filename");
      if (!/\.(txt|md)$/i.test(name)) name += ".txt";
      if (fs.exists(DOCS + "/" + name)) return alert(zh ? "文件已存在" : "File already exists");
      pathRef.current = DOCS + "/" + name;
      setFilename(name);
    }
    if (!fs.exists(DOCS)) fs.mkdir(DOCS);
    fs.writeFile(pathRef.current || `${DOCS}/${name}`, content);
    setModified(false);
  }, [fs, filename, content, t, zh]);

  useAppMenuListener("textedit", (detail) => {
    if (detail.type === "save") handleSave();
    if (detail.type === "open") handleOpen();
    if (detail.type === "toggle-wrap") setWrap(v => !v);
    if (detail.type === "new") handleNew();
    if (detail.type === "find") { search.current?.focus(); search.current?.select(); }
  }, windowId);

  const handleOpen = useCallback(() => {
    if (fs && fs.exists(DOCS)) {
      const entries = fs.readDir(DOCS).filter(e => writable(e) && /\.(txt|md)$/i.test(e.name));
      setOpenFiles(entries.map(e => ({ path: e.path, name: e.name })));
    } else {
      setOpenFiles([]);
    }
    setShowOpen(true);
  }, [fs]);

  const handleOpenFile = (f: { path: string; name: string }) => {
    if (!fs) return;
    if (!writable(fs.getEntry(f.path))) return;
    const raw = fs.readFile(f.path);
    if (raw !== null && discard()) { pathRef.current = f.path; setContent(raw); setFilename(f.name); setModified(false); }
    setShowOpen(false);
  };

  useEffect(() => {
    const path = meta?.filePath;
    if (!fs || !path || openedMetaPath.current === path) return;
    const raw = fs.readFile(path);
    if (raw === null || raw.startsWith("__public:")) return;
    openedMetaPath.current = path;
    pathRef.current = writable(fs.getEntry(path)) ? path : "";
    setContent(raw);
    setFilename(meta?.fileName ?? path.split("/").pop() ?? null);
    setModified(false);
  }, [fs, meta?.fileName, meta?.filePath]);
  function download(formatted:boolean) {
    const pre=document.createElement("pre");
    pre.textContent=content;
    pre.style.cssText="font-size:"+fontSize+"px;font-weight:"+(bold?700:400)+";font-style:"+(italic?"italic":"normal")+";text-decoration:"+(underline?"underline":"none")+";white-space:"+(wrap?"pre-wrap":"pre");
    const link=document.createElement("a");
    link.href=URL.createObjectURL(new Blob([formatted?'<meta charset="utf-8">'+pre.outerHTML:content],{type:formatted?"text/html":"text/plain"}));
    link.download=(filename||t("textedit.untitled")).replace(/\.[^.]+$/,"")+(formatted?".html":".txt");
    link.click();
    window.dispatchEvent(new CustomEvent("os:notice",{detail:(zh?"开始下载 ":"Download started · ")+link.download}));
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  }

  function tbBtn(active: boolean, onClick: () => void, label: React.ReactNode) {
    return (
      <button aria-pressed={active} onClick={onClick} className="flex items-center justify-center px-2 py-1 rounded"
        style={{ color: active ? "rgba(255,255,255,0.9)" : "rgba(255,255,255,0.4)", backgroundColor: active ? "rgba(255,255,255,0.12)" : "transparent", fontSize: 13, minWidth: 26 }}>
        {label}
      </button>
    );
  }

  return (
    <div className="text-workspace flex flex-col h-full overflow-hidden" style={{ backgroundColor: "#1e1e1e", fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif", position: "relative", animation: "fadeIn 0.2s ease" }}>
      {/* Toolbar */}
      <div className="app-tools flex items-center justify-between gap-3 px-4 flex-shrink-0" style={{ height: 48, backgroundColor: "#292e3b", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
        <div className="flex items-center gap-1">
          {([[t("textedit.new"), handleNew], [t("textedit.open"), handleOpen], [t("textedit.save"), handleSave]] as [string, () => void][]).map(([label, fn], index) => (
            <button key={label} onClick={fn} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded"
              style={{ ...normal, backgroundColor: "rgba(255,255,255,0.07)", fontSize: 12 }}>
              <ToolIcon name={index === 0 ? "new" : index === 1 ? "open" : "save"} />{label}
            </button>
          ))}
          <div className="w-px h-5 mx-1" style={{ backgroundColor: "rgba(255,255,255,0.1)" }} />
          <span className="px-3" style={{ ...dim, fontSize: 12 }}>{t("textedit.systemFont")}</span>
          <div className="flex items-center gap-0.5">
            <button onClick={() => setFontSize(s => Math.max(10, s - 1))} className="w-5 h-5 flex items-center justify-center rounded" style={dim}>&#8722;</button>
            <span className="w-6 text-center" style={{ ...normal, fontSize: 12 }}>{fontSize}</span>
            <button onClick={() => setFontSize(s => Math.min(24, s + 1))} className="w-5 h-5 flex items-center justify-center rounded" style={dim}>+</button>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {tbBtn(bold, () => setBold(v => !v), <strong>B</strong>)}
          {tbBtn(italic, () => setItalic(v => !v), <em>I</em>)}
          {tbBtn(underline, () => setUnderline(v => !v), <u>U</u>)}
          <div className="w-px h-5 mx-1" style={{ backgroundColor: "rgba(255,255,255,0.1)" }} />
          <label className="flex items-center gap-1.5 cursor-pointer" style={{ ...dim, fontSize: 12 }}>
            <input type="checkbox" checked={wrap} onChange={e => setWrap(e.target.checked)} className="w-3 h-3" /> {t("textedit.wrap")}
          </label>
        </div>
      </div>

      <div className="flex items-center overflow-x-auto whitespace-nowrap gap-3 px-4 py-2 text-xs text-white/75 bg-[#222834]">
        <button onClick={()=>download(false)}>{zh?"导出":"Export"} TXT</button>
        <button onClick={()=>download(true)}>HTML</button>
        <input ref={search} type="search" className="rounded px-2 py-1 bg-white/10" placeholder={t("menu.edit.find")} value={query} onChange={e => setQuery(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && !e.nativeEvent.isComposing) findNext(e.shiftKey); }} />
        <button className="disabled:opacity-30" disabled={!query || !content.toLowerCase().includes(query.toLowerCase())} onClick={() => findNext(true)}>{zh ? "上一处" : "Previous"} ↑</button>
        <button className="disabled:opacity-30" disabled={!query || !content.toLowerCase().includes(query.toLowerCase())} onClick={() => findNext()}>{zh ? "下一处" : "Find next"} ↓</button>
        <span className="ml-auto">{zh ? "纯文本" : "Plain text"} · {content.split("\n").length} {zh ? "行" : "lines"}</span>
      </div>
      {/* Editor */}
      <textarea ref={taRef} value={content} onChange={e => { setContent(e.target.value); setModified(true); }}
        placeholder={t("textedit.startTyping")} spellCheck={false}
        className="flex-1 px-6 py-5 outline-none border-none resize-none"
        style={{ backgroundColor: "#1e1e1e", ...normal, fontSize, lineHeight: "1.6", fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif", fontWeight: bold ? 700 : 400, fontStyle: italic ? "italic" : "normal", textDecoration: underline ? "underline" : "none", whiteSpace: wrap ? "pre-wrap" : "pre", overflowX: wrap ? "hidden" : "auto" }}
      />

      {/* Status bar */}
      <div className="flex items-center justify-between px-5 flex-shrink-0"
        style={{ height: 30, backgroundColor: "#252a34", borderTop: "1px solid rgba(255,255,255,0.06)" }}>
        <span style={{ ...dim, fontSize: 11 }}>
          {t("textedit.words")} {wordCount(content)}&nbsp;&nbsp;{t("textedit.chars")} {content.length}
          {modified && <span style={{ color: "rgba(255,180,50,0.8)", marginLeft: 8 }}>&#9679;</span>}
        </span>
        <span style={{ ...dim, fontSize: 11 }}>{filename ?? t("textedit.untitled")}</span>
      </div>

      {/* Open dialog */}
      {showOpen && (
        <div role="dialog" aria-label={t("textedit.openFile")} onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); setShowOpen(false); } }} className="absolute inset-0 flex items-center justify-center" style={{ backgroundColor: "rgba(0,0,0,0.5)", zIndex: 50 }} onClick={() => setShowOpen(false)}>
          <div className="rounded-lg overflow-hidden flex flex-col" style={{ width: 320, maxHeight: 400, backgroundColor: "#2a2a2c", border: "1px solid rgba(255,255,255,0.1)" }} onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-5 py-3" style={{ borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
              <span style={{ ...normal, fontSize: 14, fontWeight: 600 }}>{t("textedit.openFile")}</span>
              <button autoFocus aria-label={zh ? "关闭" : "Close"} onClick={() => setShowOpen(false)} style={dim}>&#10005;</button>
            </div>
            <div className="overflow-y-auto flex-1">
              {openFiles.length === 0 ? (
                <div className="flex items-center justify-center py-8"><span style={{ ...dim, fontSize: 13 }}>{t("textedit.noFiles")}</span></div>
              ) : openFiles.map(f => (
                <button key={f.path} onClick={() => handleOpenFile(f)} className="w-full text-left px-4 py-2.5 hover:bg-white/5"
                  style={{ ...normal, fontSize: 13, borderBottom: "1px solid rgba(255,255,255,0.04)" }}>
                  {f.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
