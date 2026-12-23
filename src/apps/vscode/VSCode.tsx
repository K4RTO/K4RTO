"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AppComponentProps } from "@/apps/registry";
import { useWindowManager } from "@/contexts/WindowManagerContext";
import { useFileSystemOptional } from "@/contexts/FileSystemContext";
import { useAppMenuListener } from "@/lib/menubar/appMenu";
import { useSystem, useT } from "@/contexts/SystemContext";
import CodeView from "./CodeView";
import { Minimap } from "./Minimap";
import { langFromExt as shikiLang } from "./shiki";
import { PORTFOLIO_SOURCE_ROOT, PORTFOLIO_SOURCES } from "./portfolioSources";

const EDITOR_LINE_HEIGHT = 18; // px — keeps minimap viewport math in sync with textarea CSS

// ── Safe markdown renderer (React elements, no dangerouslySetInnerHTML) ──────
function MdLine({ line }: { line: string }) {
  // Heading
  const h3 = line.match(/^### (.+)$/);
  if (h3) return <h3 style={{ fontSize: 15, fontWeight: 700, margin: "12px 0 4px", color: "#e2e8f0" }}>{h3[1]}</h3>;
  const h2 = line.match(/^## (.+)$/);
  if (h2) return <h2 style={{ fontSize: 18, fontWeight: 700, margin: "14px 0 6px", color: "#e2e8f0" }}>{h2[1]}</h2>;
  const h1 = line.match(/^# (.+)$/);
  if (h1) return <h1 style={{ fontSize: 22, fontWeight: 700, margin: "16px 0 8px", color: "#e2e8f0" }}>{h1[1]}</h1>;

  if (line.trim() === "") return <div style={{ height: 8 }} />;

  // Inline formatting: **bold**, *italic*, `code`
  const parts: React.ReactNode[] = [];
  let rest = line;
  let key = 0;

  while (rest.length > 0) {
    const boldIdx   = rest.indexOf("**");
    const italicIdx = rest.indexOf("*");
    const codeIdx   = rest.indexOf("`");

    const candidates = [
      boldIdx   >= 0 ? { idx: boldIdx,   type: "bold"   as const } : null,
      codeIdx   >= 0 ? { idx: codeIdx,   type: "code"   as const } : null,
      italicIdx >= 0 && italicIdx !== boldIdx ? { idx: italicIdx, type: "italic" as const } : null,
    ].filter((c): c is NonNullable<typeof c> => c !== null)
     .sort((a, b) => a.idx - b.idx);

    const first = candidates[0];
    if (!first) { parts.push(<span key={key++}>{rest}</span>); break; }

    if (first.idx > 0) { parts.push(<span key={key++}>{rest.slice(0, first.idx)}</span>); }

    if (first.type === "bold") {
      const end = rest.indexOf("**", first.idx + 2);
      if (end < 0) { parts.push(<span key={key++}>{rest}</span>); break; }
      parts.push(<strong key={key++} style={{ fontWeight: 700, color: "#ffffff" }}>{rest.slice(first.idx + 2, end)}</strong>);
      rest = rest.slice(end + 2);
    } else if (first.type === "italic") {
      const end = rest.indexOf("*", first.idx + 1);
      if (end < 0) { parts.push(<span key={key++}>{rest}</span>); break; }
      parts.push(<em key={key++}>{rest.slice(first.idx + 1, end)}</em>);
      rest = rest.slice(end + 1);
    } else {
      const end = rest.indexOf("`", first.idx + 1);
      if (end < 0) { parts.push(<span key={key++}>{rest}</span>); break; }
      parts.push(
        <code key={key++} style={{ backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 3, padding: "1px 4px", fontSize: 11, fontFamily: "monospace" }}>
          {rest.slice(first.idx + 1, end)}
        </code>
      );
      rest = rest.slice(end + 1);
    }
  }

  return <p style={{ margin: "4px 0", lineHeight: 1.65 }}>{parts}</p>;
}

export function MarkdownPreview({ content }: { content: string }) {
  const lines = content.split("\n");
  return (
    <div
      className="absolute inset-0 overflow-auto text-[14px]"
      style={{ backgroundColor: "#1e1e1e", color: "#d4d4d4", padding: "24px 32px" }}
    >
      {lines.map((line, i) => <MdLine key={i} line={line} />)}
    </div>
  );
}

function langFromExt(ext: string): string {
  const map: Record<string, string> = {
    ts: "TypeScript", tsx: "TypeScript React",
    js: "JavaScript", jsx: "JavaScript React",
    json: "JSON", md: "Markdown",
    txt: "Plain Text",
  };
  return map[ext] ?? ext.toUpperCase();
}

// ── Icons ────────────────────────────────────────────────────────────────────
function ExplorerIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/></svg>;
}
function SearchIconVS() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>;
}
function GitIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/></svg>;
}
function ChevronDown() {
  return <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M6 9l6 6 6-6"/></svg>;
}
function ChevronRight2() {
  return <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M9 18l6-6-6-6"/></svg>;
}
function FileIconSmall() {
  return <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><polyline points="13 2 13 9 20 9"/></svg>;
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function VSCode({ windowId }: AppComponentProps) {
  const zh = useSystem().lang === "zh";
  const searchRef = useRef<HTMLInputElement>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const loaded = useRef(false);
  const [palette, setPalette] = useState<string | null>(null);
  const [choice, setChoice] = useState(0);
  function openPalette() { setChoice(0); setPalette(""); }
  const [collapsed, setCollapsed] = useState(false);
  const { state, dispatch } = useWindowManager();
  const fs = useFileSystemOptional();
  const t = useT();
  const meta = state.windows.get(windowId)?.meta ?? {};
  // Default filename is localized — meta.fileName falls back to "Untitled"/
  // "未命名" so window title and tab label respect the lang toggle when no
  // explicit name was supplied by the launcher.
  const { filePath = "", fileName = t("vscode.defaultFilename") } = meta;

  const [content, setContent] = useState("");
  const [modified, setModified] = useState(false);
  const [preview, setPreview] = useState(false);
  // Minimap on by default — VSCode's own default. localStorage-backed so
  // power users who turn it off don't have to keep doing so.
  const [minimapOn, setMinimapOn] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    try { return JSON.parse(localStorage.getItem("k4rto.vscode.minimap") ?? "true"); }
    catch { return true; }
  });
  useEffect(() => {
    try { localStorage.setItem("k4rto.vscode.minimap", JSON.stringify(minimapOn)); } catch { /* ignore */ }
  }, [minimapOn]);
  const [activeTab, setActiveTab] = useState<"explorer" | "search" | "git">("explorer");
  const [repo,setRepo]=useState("K4RTO/K4RTO");
  const [remote,setRemote]=useState<{name:string;code:string}|null>(null);
  const [remoteStatus,setRemoteStatus]=useState("");
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  async function loadRemote(phone:boolean){
    if(!/^[\w-]+\/[\w.-]+(?:\/[\w.-]+)*$/.test(repo)||repo.split("/").some(p=>p==="."||p==="..")) {
      setRemoteStatus(zh?"输入 用户/仓库/文件":"Enter owner/repo/file");
      return;
    }
    request.current?.abort();
    const controller=request.current=new AbortController();
    const [owner,project,...path]=repo.split("/");
    setRemoteStatus(zh?"加载中…":"Loading…");
    try {
      const result=await fetch("https://api.github.com/repos/"+owner+"/"+project+"/"+(path.length?"contents/"+path.join("/"):"readme"),
        {signal:controller.signal,headers:{Accept:"application/vnd.github.raw+json"},credentials:"omit"});
      if(!result.ok) throw Error(String(result.status));
      if(Number(result.headers.get("Content-Length"))>250000) throw Error("250 KB");
      const code=await result.text();
      if(code.length>250000 || code.includes("\0")) throw Error("Text ≤ 250 KB");
      if(!controller.signal.aborted) {
        setRemote({name:path.at(-1)||"README.md",code});
        setRemoteStatus("");
        if(phone) setSidebarOpen(false);
      }
    } catch(err) {
      if(!controller.signal.aborted) setRemoteStatus((zh?"无法读取 ":"Cannot open ")+String(err));
    }
  }
  const remoteLang=shikiLang(remote?.name.split(".").pop()?.toLowerCase()||"");
  const [sidebarFiles, setSidebarFiles] = useState<{ name: string; path: string }[]>([]);
  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  const [query, setQuery] = useState("");
  const visibleFiles = activeTab === "search"
    ? sidebarFiles.filter(f => f.name.toLowerCase().includes(query.trim().toLowerCase()))
    : sidebarFiles;
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [currentFileName, setCurrentFileName] = useState(fileName);
  const [currentFilePath, setCurrentFilePath] = useState(filePath);
  const taRef = useRef<HTMLTextAreaElement>(null);

  const ext = currentFileName.split(".").pop()?.toLowerCase() ?? "";
  const isMd = ext === "md";
  const lang = langFromExt(ext);
  const shikiCodeLang = useMemo(() => shikiLang(ext), [ext]);
  // Read-only sample files under /K4RTO/Source/ default to preview mode and disable edits
  const source = fs?.getEntry(currentFilePath);
  const isPortfolioSource = currentFilePath.startsWith("/Users/guest/K4RTO/Source/") ||
    !!source?.metadata?.readonly || !!source?.metadata?.system || !!source?.content.startsWith("__public:");
  const previewAvailable = isMd || shikiCodeLang !== null;

  // Load file on mount
  useEffect(() => {
    if (!fs || loaded.current) return;
    loaded.current = true;
    // Default behavior when VSCode is launched without a file (Dock click,
    // Spotlight, etc.): open the first K4RTO portfolio sample so the user
    // lands directly on showcase code instead of an empty editor.
    const fallbackPath = `${PORTFOLIO_SOURCE_ROOT}/${PORTFOLIO_SOURCES[0]?.name ?? ""}`;
    const fallbackName = PORTFOLIO_SOURCES[0]?.name ?? "Untitled";
    const effectivePath = filePath || fallbackPath;
    const effectiveName = filePath ? fileName : fallbackName;

    dispatch({ type: "SET_TITLE", id: windowId, title: effectiveName });
    setCurrentFileName(effectiveName);
    setCurrentFilePath(effectivePath);
    // Portfolio sources default to preview mode (Shiki render)
    setPreview(effectivePath.startsWith(`${PORTFOLIO_SOURCE_ROOT}/`));

    if (!fs) return;
    if (effectivePath) {
      const raw = fs.readFile(effectivePath);
      if (raw !== null && !raw.startsWith("__public:")) {
        setContent(raw);
      }
    }

    // Load sibling files for sidebar — for the fallback case, this puts
    // the rest of the portfolio samples in the explorer next to the open one.
    const dir = effectivePath.split("/").slice(0, -1).join("/") || "/";
    if (fs.exists(dir)) {
      const entries = fs.readDir(dir)
        .filter(e => e.type === "file" && !fs.readFile(e.path)?.startsWith("__public:"))
        .map(e => ({ name: e.name, path: e.path }));
      setSidebarFiles(entries);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fs]);

  const handleChange = useCallback((val: string) => {
    setContent(val);
    setModified(true);
  }, []);

  const handleSave = useCallback(() => {
    // Use currentFilePath, not the mount-time filePath — they diverge after
    // the user switches files via the sidebar. Saving to the original meta
    // path would either overwrite the wrong file or no-op when VSCode was
    // launched without a file (filePath = "").
    if (!fs || !currentFilePath) return;
    if (isPortfolioSource) return;  // portfolio samples are read-only
    fs.writeFile(currentFilePath, content);
    setModified(false);
  }, [fs, currentFilePath, isPortfolioSource, content]);

  const handleCursorMove = useCallback(() => {
    const ta = taRef.current;
    if (!ta) return;
    const text = ta.value.slice(0, ta.selectionStart);
    const lines = text.split("\n");
    setCursor({ line: lines.length, col: lines[lines.length - 1].length + 1 });
  }, []);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "s") {
      e.preventDefault();
      handleSave();
    }
    // Tab key → insert 2 spaces
    if (e.key === "Tab" && !isPortfolioSource) {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const newVal = ta.value.slice(0, start) + "  " + ta.value.slice(end);
      setContent(newVal);
      setModified(true);
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = start + 2;
      });
    }
  }, [handleSave, isPortfolioSource]);

  useAppMenuListener("vscode", ({ type }) => {
    if (type === "save") handleSave();
    if (type === "command-palette") openPalette();
    if (type === "toggle-sidebar") setSidebarOpen(v => !v);
    if (type === "find") {
      setSidebarOpen(true); setActiveTab("search"); setCollapsed(false);
      searchRef.current?.focus(); searchRef.current?.select();
    }
  }, windowId);

  const openSidebarFile = useCallback((path: string, name: string) => {
    if (!fs || path === currentFilePath) return;
    if (modified && !window.confirm(zh ? "放弃未保存的更改？" : "Discard unsaved changes?")) return;
    const raw = fs.readFile(path);
    if (raw !== null && !raw.startsWith("__public:")) {
      setContent(raw);
      setModified(false);
      setCursor({ line: 1, col: 1 });
      setCurrentFileName(name);
      setCurrentFilePath(path);
      dispatch({ type: "SET_TITLE", id: windowId, title: name });
      // Portfolio sources default to preview mode (read-only showcase);
      // other files start in edit mode.
      setPreview(path.startsWith("/Users/guest/K4RTO/Source/"));
    }
  }, [fs, dispatch, windowId, modified, currentFilePath, zh]);

  const commands = [
    { label: t("menu.vscode.toggleSidebar"), run: () => setSidebarOpen(v => !v) },
    { label: t("vscode.sidebar.explorer"), run: () => { setActiveTab("explorer"); setSidebarOpen(true); setCollapsed(false); } },
    { label: t("vscode.activity.search"), run: () => { setActiveTab("search"); setSidebarOpen(true); setCollapsed(false); searchRef.current?.focus(); } },
    ...(previewAvailable ? [{ label: preview ? (zh ? "显示源码" : "Show source") : t("vscode.tabs.preview"), run: () => setPreview(v => !v) }] : []),
    ...(!isPortfolioSource && modified && fs ? [{ label: t("menu.file.save"), run: handleSave }] : []),
    ...sidebarFiles.filter(f => f.path !== currentFilePath).map(f => ({ label: (zh ? "打开 " : "Open ") + f.name, run: () => openSidebarFile(f.path, f.name) })),
  ].filter(c => c.label.toLowerCase().includes(palette?.trim().toLowerCase() ?? ""));
  function execute(index: number) {
    if (!commands[index]) return;
    setPalette(null);
    commands[index].run();
  }

  // Line numbers
  const lines = content.split("\n");

  return (
    <div
      data-can-save={!isPortfolioSource && !!fs && modified}
      className="relative flex h-full overflow-hidden"
      style={{ backgroundColor: "#1e1e1e", color: "#d4d4d4", fontFamily: "'SF Mono', 'Menlo', 'Monaco', 'Consolas', monospace" }}
    >
      {palette !== null && (
        <div className="absolute inset-0 z-30 bg-black/25" onClick={() => setPalette(null)}>
          <div role="dialog" aria-label={t("menu.vscode.commandPalette")} className="mx-auto mt-3 w-3/4 max-w-md rounded-md border border-white/15 bg-[#222937] p-2 text-xs shadow-xl"
            onClick={e => e.stopPropagation()}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Escape") { e.stopPropagation(); setPalette(null); }
              if (e.target instanceof HTMLInputElement && e.key === "Enter") execute(choice);
              if ((e.key === "ArrowUp" || e.key === "ArrowDown") && commands.length) {
                e.preventDefault();
                const index = (choice + (e.key === "ArrowUp" ? -1 : 1) + commands.length) % commands.length;
                setChoice(index);
                e.currentTarget.querySelectorAll("button")[index]?.scrollIntoView({ block: "nearest" });
              }
            }}>
            <input autoFocus placeholder={t("menu.vscode.commandPalette")} className="w-full rounded border border-blue-400 p-2 outline-none" value={palette}
              onChange={e => { setPalette(e.target.value); setChoice(0); }} />
            <div className="mt-1 max-h-48 overflow-auto">
              {commands.map((command, i) => <button key={command.label} onClick={() => execute(i)}
                className={"block w-full rounded p-2 text-left hover:bg-blue-500/40 " + (i === choice ? "bg-blue-600" : "")}>{command.label}</button>)}
              {!commands.length && <div className="p-2">{zh ? "没有匹配的命令" : "No matching commands"}</div>}
            </div>
          </div>
        </div>
      )}
      {/* Activity Bar */}
      <div
        className="code-activities flex flex-col items-center pt-2 gap-5 flex-shrink-0"
        style={{ width: 48, backgroundColor: "#333333", borderRight: "1px solid rgba(255,255,255,0.08)" }}
      >
        {(
          [
            ["explorer", <ExplorerIcon key="e" />],
            ["search",   <SearchIconVS key="s" />],
            ["git",      <GitIcon key="g" />],
          ] as [typeof activeTab, React.ReactNode][]
        ).map(([id, icon]) => (
          <button
            key={id}
            onClick={() => { setCollapsed(false); setActiveTab(id); setSidebarOpen(a => id === activeTab ? !a : true); }}
            className="w-10 h-10 flex items-center justify-center rounded"
            style={{ color: activeTab === id && sidebarOpen ? "#ffffff" : "rgba(255,255,255,0.45)" }}
            title={
              id === "explorer" ? t("vscode.sidebar.explorer")
              : id === "search"  ? t("vscode.activity.search")
              :                    t("vscode.activity.git")
            }
          >
            {icon}
          </button>
        ))}
      </div>

      {/* Sidebar */}
      {sidebarOpen && (
        <div
          className="code-sidebar flex flex-col flex-shrink-0 overflow-hidden"
          style={{ width: 200, backgroundColor: "#192134", borderRight: "1px solid rgba(255,255,255,0.07)" }}
        >
          {/* Sidebar header */}
          <div
            className="flex items-center px-4 py-2 flex-shrink-0 select-none text-[11px] uppercase tracking-wider"
            style={{ color: "rgba(255,255,255,0.4)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}
          >
            {t(activeTab === "explorer" ? "vscode.sidebar.explorer" : activeTab === "search" ? "vscode.activity.search" : "vscode.activity.git")}
          </div>

          {activeTab === "search" && <input ref={searchRef} className="code-search" type="search" autoFocus
            placeholder={t("vscode.activity.search")} value={query} onChange={e => setQuery(e.target.value)} />}
          {activeTab === "git" ? (
            <div className="space-y-2 p-3 text-xs text-white/80">
              <input className="w-full rounded bg-white/10 p-1" aria-label="GitHub owner/repo/file" value={repo} onChange={e=>setRepo(e.target.value)} />
              <button className="rounded bg-blue-700 p-1" onClick={e=>loadRemote(!!e.currentTarget.closest("[data-phone]"))}>{zh?"查看 GitHub 文件":"View GitHub file"}</button>
              <p>{zh?"用户/仓库[/文件] · 默认 README":"owner/repo[/file] · defaults to README"}</p>
              <p role="status">{remoteStatus}</p>
            <a className="code-source" href="https://github.com/K4RTO/K4RTO" target="_blank" rel="noopener noreferrer">
              K4RTO / K4RTO ↗
            </a>
            </div>
          ) : (
          <div className="flex-1 overflow-y-auto">
            <button onClick={() => setCollapsed(v => !v)} aria-expanded={!collapsed}
              className="flex items-center gap-1 px-4 py-1 select-none text-[12px]"
              title={currentFilePath.split("/").slice(0, -1).join("/") || "/"}
            >
              {collapsed ? <ChevronRight2 /> : <ChevronDown />}
              <span className="uppercase text-[11px] tracking-wider truncate" style={{ color: "rgba(255,255,255,0.5)" }}>
                {currentFilePath.startsWith(`${PORTFOLIO_SOURCE_ROOT}/`)
                  ? "K4RTO · Source"
                  : (currentFilePath.split("/").slice(0, -1).pop() || "Files")}
              </span>
            </button>
            {!collapsed && visibleFiles.map(f => (
              <button
                key={f.path}
                onClick={e => {openSidebarFile(f.path, f.name);if(e.currentTarget.closest("[data-phone]")) setSidebarOpen(false);}}
                className="w-full flex items-center gap-2 px-4 py-2 text-left text-[12px]"
                style={{
                  color: f.name === currentFileName ? "#ffffff" : "rgba(255,255,255,0.65)",
                  backgroundColor: f.name === currentFileName ? "rgba(255,255,255,0.1)" : "transparent",
                }}
              >
                <FileIconSmall />
                <span className="truncate">{f.name}</span>
              </button>
            ))}
            {visibleFiles.length === 0 && (
              <div className="px-4 py-2 text-[11px]" style={{ color: "rgba(255,255,255,0.25)" }}>
                {t("vscode.sidebar.noFiles")}
              </div>
            )}

          </div>
          )}
        </div>
      )}

      {/* Editor + Status Bar */}
      <div className="code-body flex flex-col flex-1 overflow-hidden">
        {/* Tab bar — w-full guarantees the bar fills the editor area's width so
            the Edit/Preview button's `ml-auto` actually has room to push against
            (without w-full, the bar collapses to content width and the button
            ends up flush against the file tab). */}
        <div
          className="flex items-center flex-shrink-0 w-full select-none"
          style={{ height: 35, backgroundColor: "#2d2d2d", borderBottom: "1px solid rgba(255,255,255,0.08)" }}
        >
          <div
            className="flex items-center px-4 h-full text-[12px] gap-2 max-w-[240px] flex-shrink-0"
            style={{ backgroundColor: "#1e1e1e", borderRight: "1px solid rgba(255,255,255,0.1)", color: "#d4d4d4" }}
            title={currentFileName}
          >
            <FileIconSmall />
            {/* truncate keeps the Preview/Edit button visible when a user opens
                a long-named file from Finder. Full name is in the title tooltip. */}
            <span className="truncate">{currentFileName}</span>
            {modified && <span style={{ color: "#e2c08d" }}>●</span>}
          </div>
          <button title={t("menu.vscode.commandPalette")} aria-label={t("menu.vscode.commandPalette")} className="px-2 text-xs text-blue-300" onClick={openPalette}>&gt;_</button>
          {/* Spacer pushes the toggles to the right of the file tab. */}
          <div className="ml-auto" />
          {/* Minimap toggle — only meaningful in raw-edit mode (preview hides
              the textarea so there's nothing for the minimap to mirror). */}
          {!preview && lines.length > 30 && (
            <button
              onClick={() => setMinimapOn(v => !v)}
              className="mr-1 px-2 py-1 rounded text-[11px]"
              style={{
                color: minimapOn ? "#ffffff" : "rgba(255,255,255,0.5)",
                backgroundColor: minimapOn ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.05)",
              }}
              title={t("vscode.minimap.tooltip")}
              aria-label={t("vscode.minimap.tooltip")}
              aria-pressed={minimapOn}
            >
              {t("vscode.minimap.label")}
            </button>
          )}
          {/* Preview/Edit toggle — works for MD (markdown render) and code (Shiki highlight) */}
          {previewAvailable && (
            <button
              onClick={() => setPreview(v => !v)}
              className="mr-2 px-2 py-1 rounded text-[11px]"
              style={{
                color: preview ? "#ffffff" : "rgba(255,255,255,0.5)",
                backgroundColor: preview ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.05)",
              }}
              title={isPortfolioSource ? t("vscode.tooltip.portfolioReadOnly") : undefined}
            >
              {preview ? isPortfolioSource ? (zh ? "源码" : "Source") : t("vscode.tabs.edit") : t("vscode.tabs.preview")}
            </button>
          )}
        </div>

        {/* Editor area */}
        <div className="flex-1 overflow-hidden relative">
          {activeTab==="git" && remote ? <div className="absolute inset-0 flex flex-col bg-neutral-900">
            <button className="shrink-0 p-2 text-left text-xs text-white" onClick={()=>setRemote(null)}>× GitHub · {remote.name} · {zh?"只读":"Read only"}</button>
            <div className="relative flex-1 overflow-auto select-text text-white">
              {remoteLang?<CodeView key={remote.name+remote.code.length} lang={remoteLang} code={remote.code}/>:<pre>{remote.code}</pre>}
            </div>
          </div> : preview && isMd ? (
            <MarkdownPreview content={content} />
          ) : preview && shikiCodeLang ? (
            <CodeView code={content} lang={shikiCodeLang} />
          ) : (
            <div className="flex h-full overflow-hidden">
              {/* Line numbers */}
              <div
                ref={gutter} className="overflow-hidden flex-shrink-0 py-2 text-right text-[12px] select-none"
                style={{ width: 48, paddingRight: 12, color: "rgba(255,255,255,0.2)", lineHeight: "18px", paddingTop: 8, backgroundColor: "#1e1e1e", userSelect: "none" }}
              >
                {lines.map((_, i) => (
                  <div key={i} style={{ height: 18 }}>{i + 1}</div>
                ))}
              </div>
              {/* Textarea */}
              <textarea
                ref={taRef} key={currentFilePath} wrap="off"
                onScroll={e => { if (gutter.current) gutter.current.scrollTop = e.currentTarget.scrollTop; }}
                value={content}
                readOnly={isPortfolioSource}
                onChange={e => handleChange(e.target.value)}
                onKeyDown={handleKeyDown}
                onKeyUp={handleCursorMove}
                onClick={handleCursorMove}
                spellCheck={false}
                className="flex-1 resize-none outline-none border-none"
                style={{
                  backgroundColor: "#1e1e1e",
                  color: "#d4d4d4",
                  fontSize: 12,
                  lineHeight: "18px",
                  fontFamily: "'SF Mono', 'Menlo', 'Monaco', 'Consolas', monospace",
                  caretColor: "#aeafad",
                  paddingTop: 8,
                  paddingBottom: 8,
                  paddingLeft: 10,
                  paddingRight: 24,
                }}
                placeholder={t("vscode.placeholder")}
              />
              {/* Minimap — only in raw edit mode (preview modes already show
               *  the rendered output, no value in a minimap there). Hidden
               *  when the file is too short to need navigation aid. */}
              {minimapOn && content.split("\n").length > 30 && (
                <Minimap code={content} textareaRef={taRef} lineHeight={EDITOR_LINE_HEIGHT} />
              )}
            </div>
          )}
        </div>

        {/* Status bar */}
        <div
          className="flex items-center justify-between px-3 flex-shrink-0 select-none"
          style={{ height: 22, backgroundColor: "#007acc", color: "rgba(255,255,255,0.9)", fontSize: 11 }}
        >
          <div className="flex items-center gap-3">
            {isPortfolioSource ? <span>K4RTO · {zh ? "只读" : "Read only"}</span> :
              <button onClick={handleSave} disabled={!modified || !fs} className="disabled:opacity-40">{t("menu.file.save")}</button>}
            {modified && <span>{t("vscode.status.modified")}</span>}
          </div>
          <div className="flex items-center gap-3">
            <span>{t("vscode.status.position", { line: String(cursor.line), col: String(cursor.col) })}</span>
            <span>{lang}</span>
            <span>{t("vscode.status.encoding")}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
