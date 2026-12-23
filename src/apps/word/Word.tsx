"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import DOMPurify from "dompurify";

const richPrefix = "K4RTO_WORD_V1\n";
function cleanDocument(html:string) {
  return DOMPurify.sanitize(html,{
    ALLOWED_TAGS:["b","strong","i","em","u","br","p","div","span","table","tbody","tr","td","th","ul","ol","li"],
    ALLOWED_ATTR:["align","border","cellpadding"],
  });
}
import type { AppComponentProps } from "@/apps/registry";
import { useWindowManager } from "@/contexts/WindowManagerContext";
import { useFileSystemOptional } from "@/contexts/FileSystemContext";
import { useAppMenuListener } from "@/lib/menubar/appMenu";
import { useSystem, useT } from "@/contexts/SystemContext";

function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

// ── Ribbon Icons ──────────────────────────────────────────────────────────────
function BoldIcon()      { return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M6 4h8a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z"/><path d="M6 12h9a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z"/></svg>; }
function ItalicIcon()    { return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="19" y1="4" x2="10" y2="4"/><line x1="14" y1="20" x2="5" y2="20"/><line x1="15" y1="4" x2="9" y2="20"/></svg>; }
function UnderlineIcon() { return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 3v7a6 6 0 0 0 6 6 6 6 0 0 0 6-6V3"/><line x1="4" y1="21" x2="20" y2="21"/></svg>; }
function AlignLeftIcon() { return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="17" y1="10" x2="3" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="17" y1="18" x2="3" y2="18"/></svg>; }
function AlignCenterIcon(){ return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="21" y1="10" x2="3" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="21" y1="18" x2="3" y2="18"/></svg>; }
function AlignRightIcon(){ return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="21" y1="10" x2="7" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="7" y2="14"/><line x1="21" y1="18" x2="3" y2="18"/></svg>; }
function SaveIcon()      { return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>; }

type Align = "left" | "center" | "right";

export default function Word({ windowId }: AppComponentProps) {
  const { state, dispatch } = useWindowManager();
  const zh = useSystem().lang === "zh";
  const [savedPath, setSavedPath] = useState("");
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const loaded = useRef(false);
  const fs = useFileSystemOptional();
  const t = useT();
  const meta = state.windows.get(windowId)?.meta ?? {};
  // Default filename is localized — meta.fileName falls back to
  // "Document.docx"/"文档.docx" so window title respects the lang toggle.
  const { filePath = "", fileName = t("word.defaultFilename") } = meta;

  const [content, setContent] = useState("");
  const [modified, setModified] = useState(false);
  const [bold, setBold] = useState(false);
  const [italic, setItalic] = useState(false);
  const [underline, setUnderline] = useState(false);
  const [align, setAlign] = useState<Align>("left");
  const [fontSize, setFontSize] = useState(14);
  const [landscape,setLandscape]=useState(false);
  const editorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (loaded.current || !fs) return;
    loaded.current = true;
    dispatch({ type: "SET_TITLE", id: windowId, title: fileName });
    if (!fs || !filePath) return;
    const raw = fs.readFile(filePath);
    if (raw !== null && !raw.startsWith("__public:")) {
      if (raw.startsWith(richPrefix) && editorRef.current) {
        editorRef.current.innerHTML = cleanDocument(raw.slice(richPrefix.length));
        setContent(editorRef.current.innerText);
      } else {
        setContent(raw);
        if (editorRef.current) editorRef.current.innerText = raw;
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fs]);

  const handleInput = useCallback(() => {
    if (editorRef.current) {
      setContent(editorRef.current.innerText);
      setModified(true);
    }
  }, []);

  const handleSave = useCallback(() => {
    if (!fs) return;
    let path = filePath || savedPath;
    const original = path && fs.getEntry(path);
    if (original && (original.metadata?.readonly || original.metadata?.system || original.type !== "file" || original.content.startsWith("__public:"))) {
      return window.alert(zh ? "只读文档" : "Read-only document");
    }
    if (!path) {
      const name = window.prompt(zh ? "文档名" : "Document name", fileName)?.trim();
      if (!name) return;
      if (name.includes("/")) return alert(zh ? "文件名无效" : "Invalid filename");
      path = "/Users/guest/Documents/" + (/\.docx$/i.test(name) ? name : name + ".docx");
      if (fs.exists(path)) return alert(zh ? "文件已存在" : "File already exists");
      setSavedPath(path);
      dispatch({ type: "SET_TITLE", id: windowId, title: path.split("/").pop()! });
    }
    const html=editorRef.current?.innerHTML;
    fs.writeFile(path, html && /<(table|b|i|u|strong|em)\b/i.test(html) ? richPrefix+cleanDocument(html) : content);
    setModified(false);
  }, [fs, filePath, content, savedPath, zh, dispatch, windowId, fileName]);

  function printDocument() {
    if (!content.trim()) return;
    const frame = document.createElement("iframe");
    frame.title = t("menu.file.print");
    frame.style.cssText = "position:fixed;width:0;height:0;border:0";
    document.body.append(frame);
    const page = frame.contentDocument;
    const target = frame.contentWindow;
    if (!page || !target) { frame.remove(); return; }
    page.body.style.cssText = "white-space:pre-wrap;overflow-wrap:anywhere;font-family:Georgia,serif;line-height:1.7";
    page.body.style.fontSize = fontSize + "px";
    const style=page.createElement("style");
    style.textContent="@page { size:A4 "+(landscape?"landscape":"portrait")+"; margin:18mm } table{width:100%;border-collapse:collapse}td{padding:6px;border:1px solid #666}";
    page.head.append(style);
    page.body.innerHTML=cleanDocument(editorRef.current?.innerHTML ?? "");
    target.addEventListener("afterprint", () => frame.remove(), { once: true });
    window.setTimeout(() => frame.remove(), 60000);
    target.print();
  }

  useAppMenuListener("word", ({ type }) => {
    if (type === "save") handleSave();
    if (type === "print") printDocument();
    if (type === "find") { search.current?.focus(); search.current?.select(); }
  }, windowId);

  function findNext() {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection || !query) return;
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    let first: Range | undefined;
    scan: for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.toLowerCase() ?? "";
      for (let i = text.indexOf(query.toLowerCase()); i >= 0; i = text.indexOf(query.toLowerCase(), i + query.length)) {
        const range = document.createRange();
        range.setStart(node, i); range.setEnd(node, i + query.length);
        first ??= range;
        if (!selection.rangeCount || !editor.contains(selection.anchorNode) || selection.getRangeAt(0).comparePoint(node, i) > 0 || (selection.focusNode === node && selection.focusOffset === i)) {
          first = range;
          break scan;
        }
      }
    }
    if (!first) return alert(zh ? "未找到匹配项" : "No matches");
    editor.focus();
    selection.removeAllRanges(); selection.addRange(first);
    first.startContainer.parentElement?.scrollIntoView({ block: "nearest" });
  }

  const execCmd = useCallback((cmd: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, value);
  }, []);

  const toggleBold      = useCallback(() => { execCmd("bold");      setBold(v => !v);      }, [execCmd]);
  const toggleItalic    = useCallback(() => { execCmd("italic");    setItalic(v => !v);    }, [execCmd]);
  const toggleUnderline = useCallback(() => { execCmd("underline"); setUnderline(v => !v); }, [execCmd]);

  const setAlignment = useCallback((a: Align) => {
    setAlign(a);
    const cmds: Record<Align, string> = { left: "justifyLeft", center: "justifyCenter", right: "justifyRight" };
    execCmd(cmds[a]);
  }, [execCmd]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "s") {
      e.preventDefault();
      handleSave();
    }
  }, [handleSave]);

  function ribbonBtn(active: boolean, onClick: () => void, icon: React.ReactNode, title: string) {
    return (
      <button
        onMouseDown={e => e.preventDefault()}
        onClick={onClick} aria-pressed={active}
        title={title}
        className="flex items-center justify-center rounded"
        style={{
          width: 28, height: 26,
          backgroundColor: active ? "rgba(0,100,255,0.18)" : "transparent",
          border: active ? "1px solid rgba(0,100,255,0.4)" : "1px solid transparent",
          color: active ? "#1a6ef5" : "#2c2c2c",
          cursor: "pointer",
        }}
      >
        {icon}
      </button>
    );
  }

  const words = wordCount(content);
  const chars = content.length;

  return (
    <div
      data-can-print={!!content.trim()} className="word-sheet flex flex-col h-full overflow-hidden"
      style={{ backgroundColor: "#f0f0f0", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}
    >
      {/* Title bar supplement */}
      <div
        className="flex items-center flex-shrink-0 select-none"
        style={{ height: 42, padding: "0 20px", background: "linear-gradient(110deg,#194483,#2970bd)", borderBottom: "1px solid rgba(0,0,0,0.2)" }}
      >
        <span className="text-[12px] font-medium" style={{ color: "rgba(255,255,255,0.9)" }}>
          {savedPath.split("/").pop() || fileName}{modified ? " ●" : ""}
        </span>
        <div className="flex-1" />
        <input ref={search} type="search" value={query} onChange={e => setQuery(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter") findNext(); }}
          className="rounded bg-white/15 px-2 py-1 text-white text-xs w-32" placeholder={t("menu.edit.find")} />
        <button disabled={!query} className="mx-2 text-white disabled:opacity-40" onClick={findNext} title={t("menu.edit.find")}>↓</button>
        <button disabled={!content.trim()} onClick={printDocument} className="mr-3 text-xs text-white disabled:opacity-40">{t("menu.file.print").replace(/…$/, "")} / PDF</button>
        <button disabled={!fs}
          onClick={handleSave}
          className="flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px]"
          style={{ backgroundColor: "rgba(255,255,255,0.15)", color: "rgba(255,255,255,0.9)" }}
        >
          <SaveIcon /> {t("word.ribbon.save")}
        </button>
      </div>

      {/* Ribbon */}
      <div
        className="app-tools word-tools flex items-center gap-1.5 flex-shrink-0 select-none"
        style={{ height: 48, padding: "0 20px", backgroundColor: "#ffffff", borderBottom: "1px solid #d0d0d0", boxShadow: "0 1px 3px rgba(0,0,0,0.07)" }}
      >
        {/* Font size */}
        <div className="flex items-center gap-1 mr-2">
          <button
            onMouseDown={e => e.preventDefault()} onClick={() => setFontSize(s => Math.max(8, s - 1))} disabled={fontSize === 8}
            className="w-5 h-6 flex items-center justify-center rounded text-[14px]"
            style={{ color: "#2c2c2c", backgroundColor: "transparent" }}
          >−</button>
          <span className="text-[12px] w-6 text-center" style={{ color: "#2c2c2c" }}>{fontSize}</span>
          <button
            onMouseDown={e => e.preventDefault()} onClick={() => setFontSize(s => Math.min(36, s + 1))} disabled={fontSize === 36}
            className="w-5 h-6 flex items-center justify-center rounded text-[14px]"
            style={{ color: "#2c2c2c", backgroundColor: "transparent" }}
          >+</button>
        </div>

        {/* Separator */}
        <div className="w-px h-6 mx-1" style={{ backgroundColor: "#d0d0d0" }} />

        {/* Bold / Italic / Underline */}
        {ribbonBtn(bold,      toggleBold,      <BoldIcon />,      t("word.ribbon.bold"))}
        {ribbonBtn(italic,    toggleItalic,    <ItalicIcon />,    t("word.ribbon.italic"))}
        {ribbonBtn(underline, toggleUnderline, <UnderlineIcon />, t("word.ribbon.underline"))}

        {/* Separator */}
        <div className="w-px h-6 mx-1" style={{ backgroundColor: "#d0d0d0" }} />

        {/* Alignment */}
        {ribbonBtn(align === "left",   () => setAlignment("left"),   <AlignLeftIcon />,   t("word.ribbon.alignLeft"))}
        {ribbonBtn(align === "center", () => setAlignment("center"), <AlignCenterIcon />, t("word.ribbon.center"))}
        {ribbonBtn(align === "right",  () => setAlignment("right"),  <AlignRightIcon />,  t("word.ribbon.alignRight"))}
        <button className="px-2 text-xs text-neutral-800" onMouseDown={e=>e.preventDefault()}
          onClick={()=>{execCmd("insertHTML",'<table border="1"><tbody>'+('<tr>'+'<td>…</td>'.repeat(3)+'</tr>').repeat(3)+'</tbody></table><p><br></p>');handleInput()}}>
          {zh?"插入表格":"Table"} 3×3
        </button>
        <button className="px-2 text-xs text-neutral-800" onClick={()=>setLandscape(v=>!v)}>A4 · {landscape?(zh?"横向":"Landscape"):(zh?"纵向":"Portrait")}</button>
      </div>

      {/* Document area */}
      <div
        className="flex-1 overflow-auto flex justify-center py-8 px-4"
        style={{ background: "linear-gradient(#d3dce9,#e8edf4)" }}
      >
        {/* Paper */}
        <div
          style={{
            width: "100%",
            alignSelf: "flex-start",
            maxWidth: landscape ? 1018 : 720,
            minHeight: landscape ? 720 : 1018,
            backgroundColor: "#ffffff",
            boxShadow: "0 2px 12px rgba(0,0,0,0.18), 0 1px 3px rgba(0,0,0,0.1)",
            padding: "clamp(22px, 6cqw, 48px) clamp(24px, 8cqw, 64px)",
            borderRadius: 7,
          }}
        >
          <div
            ref={editorRef}
            className="[&_table]:w-full [&_td]:border [&_td]:border-neutral-500 [&_td]:p-1"
            contentEditable
            suppressContentEditableWarning
            onInput={handleInput}
            onKeyDown={handleKeyDown}
            style={{
              outline: "none",
              minHeight: 300,
              fontSize: fontSize,
              lineHeight: 1.7,
              color: "#1a1a1a",
              fontFamily: "Georgia, 'Times New Roman', serif",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
            }}
            data-placeholder={t("word.placeholder")}
          />
        </div>
      </div>

      {/* Status bar */}
      <div
        className="flex items-center justify-between flex-shrink-0 select-none"
        style={{ height: 26, padding: "0 20px", backgroundColor: "#2b579a", color: "rgba(255,255,255,0.85)", fontSize: 11 }}
      >
        <span>{zh ? "本地文档" : "Local document"} · {words} {t("word.status.words")}&nbsp;&nbsp;{chars} {t("word.status.characters")}</span>
        <span style={{ color: "rgba(255,255,255,0.6)" }}>
          {modified ? t("word.status.unsavedChanges") : t("word.status.saved")}
        </span>
      </div>

      {/* Placeholder style */}
      <style>{`
        [data-placeholder]:empty:before {
          content: attr(data-placeholder);
          color: #aaa;
          pointer-events: none;
        }
      `}</style>
    </div>
  );
}
