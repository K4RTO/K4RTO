"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AppComponentProps } from "@/apps/registry";
import { useWindowManager } from "@/contexts/WindowManagerContext";
import { useAppMenuListener } from "@/lib/menubar/appMenu";
import { useSystem, useT } from "@/contexts/SystemContext";
import { Player } from "./Player";
import { VibeVisualizer } from "./VibeVisualizer";

// Replace with your Spotify playlist/album/artist ID
const DEFAULT_PLAYLIST_ID = "2TxYMRU5iU2rzWaYqz9yh2";

type VizMode = "off" | "bars" | "wave";

export default function Music({ windowId }: AppComponentProps) {
  const { state } = useWindowManager();
  const t = useT();
  const windowMeta = state.windows.get(windowId)?.meta as Record<string, string> | undefined;
  const playlistId = windowMeta?.playlistId && /^[a-zA-Z0-9]{22}$/.test(windowMeta.playlistId) ? windowMeta.playlistId : DEFAULT_PLAYLIST_ID;
  const zh = useSystem().lang === "zh";
  const [playerVersion, setPlayerVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const link = "https://open.spotify.com/playlist/" + playlistId;
  const [library, setLibrary] = useState(false);
  const [tint, setTint] = useState("#1ed760");
  useAppMenuListener("music", ({ type }) => {
    if (type === "open-playlist") window.open(link, "_blank", "noopener,noreferrer");
    if (type === "reload") { setLoading(true); setPlayerVersion(n => n + 1); }
    if (type === "bars" || type === "wave" || type === "off") setMode(type);
    if (type === "toggle-library") setLibrary(v => !v);
  }, windowId);

  // Vibe Mode toggle (procedural visual style). localStorage-backed.
  const [vizMode, setVizMode] = useState<VizMode>(() => {
    if (typeof window === "undefined") return "bars";
    try {
      const raw = localStorage.getItem("k4rto.music.viz") ?? '"bars"';
      const v = JSON.parse(raw);
      return v === "off" || v === "bars" || v === "wave" ? v : "bars";
    } catch { return "bars"; }
  });
  function setMode(m: VizMode) {
    if (m === "off") stopCapture();
    setVizMode(m);
    try { localStorage.setItem("k4rto.music.viz", JSON.stringify(m)); } catch { /* ignore */ }
  }

  // ── Live tab-audio capture ──────────────────────────────────────────────
  //
  // Spotify plays in a cross-origin iframe, so Web Audio can't touch its
  // audio output via MediaElementAudioSourceNode. The escape hatch is
  // getDisplayMedia({ audio: true }): the browser shows a system prompt
  // letting the user pick a tab + check "Share tab audio", at which point
  // we get a real MediaStream we can feed into an AnalyserNode.
  //
  // The user has to do this every time the app reloads (tab-audio capture
  // permission cannot be persisted — that's a deliberate browser-vendor
  // anti-abuse policy). It's worth it because the alternative — pretending
  // the procedural visualiser is reactive — is dishonest.

  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [captureState, setCaptureState] = useState<"pending" | "idle" | "live" | "denied" | "unsupported">("idle");
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const request = useRef(0);
  const stopCapture = useCallback(() => {
    request.current++;
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    audioCtxRef.current?.close().catch(() => { /* already closed */ });
    audioCtxRef.current = null;
    setAnalyser(null);
    setCaptureState("idle");
  }, []);

  const minimized = state.windows.get(windowId)?.status === "minimized";
  useEffect(() => { if (minimized) stopCapture(); }, [minimized,stopCapture]);

  const startCapture = useCallback(async () => {
    // Feature detect — Firefox stable lacks tab-audio capture; Safari only
    // gained it in 17. Tell the user instead of throwing.
    if (typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getDisplayMedia) {
      setCaptureState("unsupported");
      return;
    }
    const id = ++request.current;
    setCaptureState("pending");
    try {
      // `video: true` is required by the API even though we only want audio —
      // we immediately stop the video track to avoid using camera/screen
      // resources. Some browsers reject `{ audio: true, video: false }`.
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: true,
      });
      if (request.current !== id) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) {
        // The user shared a tab but forgot to check "Share tab audio", or
        // the source has no audio. Stop everything and tell them.
        stream.getTracks().forEach(t => t.stop());
        setCaptureState("denied"); // re-uses the denied UI ("no audio in stream")
        return;
      }
      // Stop the video track — we don't paint it anywhere and it wastes
      // GPU + battery to keep encoding.
      stream.getVideoTracks().forEach(track => track.stop());

      // Wire up Web Audio. AudioContext stays alive until stopCapture().
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      streamRef.current = stream;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const node = ctx.createAnalyser();
      node.fftSize = 2048;
      node.smoothingTimeConstant = 0.82;
      source.connect(node);
      // NOTE: we deliberately do NOT connect to ctx.destination — that would
      // play the captured audio back through the user's speakers (echoing
      // Spotify). The AnalyserNode reads samples regardless of destination.

      // If the user revokes share (e.g. clicks "Stop sharing" in Chrome's
      // bottom banner), the track ends → fall back to procedural cleanly.
      audioTracks[0].onended = () => stopCapture();

      setAnalyser(node);
      setCaptureState("live");
    } catch (e) {
      // User cancelled the share dialog OR browser blocked. Either way,
      // sit back at procedural.
      void e;
      if (request.current === id) stopCapture();
    }
  }, [stopCapture]);

  // Tear down on unmount — never leave a screen-capture track running.
  useEffect(() => {
    return () => {
      request.current++;
      streamRef.current?.getTracks().forEach(track => track.stop());
      audioCtxRef.current?.close().catch(() => { /* ignore */ });
    };
  }, []);

  const [mini,setMini]=useState(false);
  const {dispatch}=useWindowManager();
  const full=useRef(state.windows.get(windowId)?.rect);
  function resize(){
    if (!mini) stopCapture();
    if (document.querySelector('[data-phone][data-app="music"]')) {setMini(!mini);return;}
    const rect=state.windows.get(windowId)?.rect;
    if(!rect)return;
    if(!mini)full.current=rect;
    dispatch({type:"RESIZE_WINDOW",id:windowId,rect:mini && full.current?full.current:{...rect,width:380,height:256}});
    setMini(!mini);
  }

  return (
    <div data-mini={mini} style={{background:"radial-gradient(ellipse at top left,"+tint+"50,transparent 75%),#0b1016"}} data-library={library} data-viz={vizMode} className="flex flex-col w-full h-full bg-black overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs text-white/80">
        <button aria-pressed={mini} data-command="mini" onClick={resize}>{mini?(zh?"展开":"Expand"):"Mini"}</button>
        <button aria-expanded={library} onClick={() => setLibrary(v => !v)}>{library ? "▾" : "▸"} {zh ? "资料库" : "Library"}</button>
        <a className="hover:underline" target="_blank" rel="noopener noreferrer" href="https://accounts.spotify.com/login">{zh ? "登录 Spotify ↗" : "Spotify login ↗"}</a>
        <button title={zh ? "登录后重新加载播放器" : "Reload player after login"} onClick={() => { setLoading(true); setPlayerVersion(n => n + 1); }}>{zh ? "登录后重载" : "Reload after login"}</button>
        <a href={link} target="_blank" rel="noopener noreferrer" className="text-emerald-300 hover:underline"
          title={zh ? "曲目可能仅支持试听，在 Spotify 打开歌单" : "Playback may be limited to previews. Open playlist in Spotify"}>
          {loading && "… "}{zh ? "打开歌单 ↗" : "Open playlist ↗"}
        </a>
        {!mini && vizMode !== "off" && <label className="flex items-center gap-2">{zh ? "频谱颜色" : "Visualizer color"}
          <input type="color" className="h-5 w-6" value={tint} onChange={e => setTint(e.target.value)} />
        </label>}
      </div>
      {library && <a className="bg-emerald-950 px-3 py-2 text-xs text-emerald-200" target="_blank" rel="noopener noreferrer" href={`https://open.spotify.com/playlist/${playlistId}`}>
        {playlistId === DEFAULT_PLAYLIST_ID ? "K4RTO · " : ""}{zh ? "在 Spotify 打开当前歌单" : "Open current playlist in Spotify"} ↗
      </a>}
      <Player key={playerVersion} playlist={playlistId} onReady={()=>setLoading(false)}/>
      {/* Visualizer strip below the Spotify embed.
       *  When `analyser` is non-null we're rendering live frequency / time-
       *  domain data from the user-shared tab audio; otherwise procedural
       *  sine sums. The label and Capture button reflect the state. */}
      {!mini && vizMode !== "off" && (
        <div
          className="music-deck flex-shrink-0 relative"
          style={{
            backgroundColor: "#0a0a0a",
            borderTop: "1px solid rgba(255,255,255,0.06)",
          }}
        >
          <div className="flex items-center justify-center flex-wrap gap-2">
            {/* Capture / Stop button. Color shifts to Spotify green when live. */}
            <button
              disabled={captureState === "pending" || captureState === "unsupported"}
              onClick={captureState === "live" ? stopCapture : startCapture}
              className="px-2 h-5 rounded text-[10px] font-medium disabled:opacity-40"
              style={{
                backgroundColor: captureState === "live" ? "rgba(30,215,96,0.9)" : "rgba(0,0,0,0.55)",
                color: captureState === "live" ? "black" : "rgba(255,255,255,0.85)",
                border: `1px solid ${captureState === "live" ? "rgba(30,215,96,0.5)" : "rgba(255,255,255,0.12)"}`,
              }}
              title={captureState === "live" ? t("music.capture.stop") : t("music.capture.start")}
            >
              {captureState === "live" ? "● LIVE" : t("music.capture.btn")}
            </button>

            {/* Mode picker. */}
            <div
              className="flex items-center gap-0.5 px-1 py-0.5 rounded-md"
              style={{
                backgroundColor: "rgba(0,0,0,0.55)",
                border: "1px solid rgba(255,255,255,0.06)",
                backdropFilter: "blur(8px)",
                WebkitBackdropFilter: "blur(8px)",
              }}
            >
              {(["bars", "wave", "off"] as const).map(m => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className="px-2 h-5 rounded text-[10px]"
                  style={{
                    color: vizMode === m ? "white" : "rgba(255,255,255,0.5)",
                    backgroundColor: vizMode === m ? "rgba(255,255,255,0.12)" : "transparent",
                  }}
                  title={t(`music.viz.${m}`)}
                  aria-pressed={vizMode === m}
                >
                  {t(`music.viz.${m}`)}
                </button>
              ))}
            </div>
          </div>

          {!minimized && <VibeVisualizer tint={tint} mode={vizMode} height={36} analyser={analyser} />}
          <span
            className="block text-center"
            style={{
              fontSize: 9,
              color: captureState === "live" ? "rgba(30,215,96,0.85)" : "rgba(255,255,255,0.7)",
              pointerEvents: "none",
              letterSpacing: "0.04em",
            }}
          >
            {captureState === "live" ? t("music.capture.liveLabel") : t("music.viz.label")}
          </span>

          {/* One-time hint after the user clicks the share dialog but forgot
           *  to enable audio sharing — most common failure mode of this API. */}
          {captureState === "denied" && (
            <div
              className="block text-center"
              style={{

                fontSize: 9.5,
                color: "rgba(255,180,80,0.95)",
                maxWidth: "100%",
                lineHeight: 1.35,
              }}
            >
              {t("music.capture.hintNoAudio")}
            </div>
          )}
          {captureState === "unsupported" && (
            <div
              className="block text-center"
              style={{

                fontSize: 9.5,
                color: "rgba(255,120,120,0.95)",
                maxWidth: "100%",
                lineHeight: 1.35,
              }}
            >
              {t("music.capture.unsupported")}
            </div>
          )}
        </div>
      )}
      {!mini && vizMode === "off" && (
        <button
          onClick={() => setMode("bars")}
          className="flex-shrink-0 text-[11px] py-1"
          style={{
            backgroundColor: "rgba(255,255,255,0.04)",
            color: "rgba(255,255,255,0.5)",
            borderTop: "1px solid rgba(255,255,255,0.06)",
          }}
          title={t("music.viz.show")}
        >{t("music.viz.show")}</button>
      )}
    </div>
  );
}
