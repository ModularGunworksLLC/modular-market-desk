"use client";

import{useRef,useState}from"react";

import{fileToVisionBase64}from"@/lib/vision-client";

export function PhotoAiButton({onDetected}:{onDetected:(id:{manufacturer?:string;model?:string;variant?:string;caliber?:string;category?:string})=>void}){const r=useRef<HTMLInputElement>(null),[busy,setBusy]=useState(false);async function go(f:File|null){if(!f)return;setBusy(true);try{const img=await fileToVisionBase64(f),res=await fetch("/api/trade-in/identify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({images:[img]})}),d=await res.json();if(d?.ok&&d?.identity)onDetected(d.identity);}finally{setBusy(false);if(r.current)r.current.value="";}}return(<><input ref={r}type="file"accept="image/*"className="hidden"onChange={e=>void go(e.target.files?.[0]??null)}/><button type="button"disabled={busy}onClick={()=>r.current?.click()}className="rounded-md border border-desk-accent/50 bg-desk-accent/10 px-2.5 py-2 text-xs font-medium text-desk-accent hover:bg-desk-accent/20 disabled:opacity-50">{busy?"Scanning…":"Scan Photo (AI)"}</button></>);}