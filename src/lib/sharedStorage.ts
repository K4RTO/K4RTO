"use client";
import {useSyncExternalStore} from "react";

// One snapshot per desktop session, shared by every window of the app.
export function sharedStorage<T extends object>(key:string, initial:T, normalize:(value:T)=>T=value=>value) {
  let current:T|undefined;
  const listeners=new Set<()=>void>();
  const read=()=>{
    if(!current){
      try{
        const value=JSON.parse(localStorage.getItem(key)||"null");
        if(value && typeof value==="object" && Array.isArray(value)===Array.isArray(initial)) current=normalize(value);
      }catch{}
    }
    return current??=initial;
  };
  const subscribe=(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn);};};
  function write(value:T|((previous:T)=>T)){
    current=normalize(typeof value==="function"?(value as (previous:T)=>T)(read()):value);
    try{localStorage.setItem(key,JSON.stringify(current));}
    catch{window.dispatchEvent(new CustomEvent("os:notice",{detail:"Storage unavailable · 未能写入本地存储"}));}
    listeners.forEach(listener=>listener());
  }
  return function useShared(){return [useSyncExternalStore(subscribe,read,()=>initial),write] as const;};
}
