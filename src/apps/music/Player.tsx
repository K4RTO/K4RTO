"use client";
import {useEffect,useRef} from "react";

interface Controller {
  togglePlay():void;
  destroy():void;
  addListener(type:"playback_update",fn:(event:{data:{position:number;duration:number;isPaused:boolean;isBuffering:boolean}})=>void):void;
}
interface EmbedApi {
  createController(el:HTMLElement,options:{uri:string;width:string;height:string;theme:string},callback:(controller:Controller)=>void):void;
}
let ready: Promise<EmbedApi>|undefined;
function connect(){
  return ready ??= new Promise<EmbedApi>((resolve,reject)=>{
    const script=document.createElement("script");
    Object.assign(window,{onSpotifyIframeApiReady:resolve});
    script.src="https://open.spotify.com/embed/iframe-api/v1";
    script.onerror=()=>{ready=undefined;reject();};
    document.head.appendChild(script);
  });
}

export function Player({playlist,onReady}:{playlist:string;onReady:()=>void}){
  const root=useRef<HTMLDivElement>(null);
  const notify=useRef(onReady);
  notify.current=onReady;
  useEffect(()=>{
    const host=root.current!;
    let active=true, fallback=false, controller:Controller|undefined;
    const toggle=()=>controller?.togglePlay();
    const emit=(detail:unknown)=>window.dispatchEvent(new CustomEvent("os:playback",{detail}));
    function plain(){
      if(!active||fallback||host.querySelector("iframe"))return;
      fallback=true;
      const frame=document.createElement("iframe");
      frame.allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture";
      frame.title="K4RTO · Spotify";
      frame.onload=()=>notify.current();
      frame.src="https://open.spotify.com/embed/playlist/"+playlist+"?theme=0";
      host.replaceChildren(frame);
    }
    const timeout=window.setTimeout(plain,2400);
    connect().then(api=>{
      if(!active||fallback)return;
      const el=document.createElement("div");
      host.replaceChildren(el);
      api.createController(el,{uri:"spotify:playlist:"+playlist,width:"100%",height:"100%",theme:"0"},c=>{
        if(!active||fallback){c.destroy();return;}
        controller=c;
        let last="";
        c.addListener("playback_update",({data})=>{
          if(!active || !data.duration)return;
          const status={playing:!data.isPaused && !data.isBuffering,seconds:Math.floor(data.position/1000),duration:Math.floor(data.duration/1000)};
          const key=JSON.stringify(status);
          if(last!==key){last=key;emit(status);}
        });
      });
      const iframe=host.querySelector("iframe");
      if(iframe){iframe.title="K4RTO · Spotify";iframe.addEventListener("load",()=>notify.current());}
    }).catch(plain);
    window.addEventListener("os:toggle",toggle);
    return ()=>{active=false;clearTimeout(timeout);window.removeEventListener("os:toggle",toggle);emit(null);controller?.destroy();host.replaceChildren();};
  },[playlist]);
  return <div className="spotify-host" ref={root}/>;
}
