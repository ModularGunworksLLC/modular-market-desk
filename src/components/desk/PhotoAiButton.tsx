
"use client";

import { useRef, useState } from "react";

import { fileToVisionBase64 } from "@/lib/vision-client";

export function PhotoAiButton({ onDetected }: { onDetected: (id: { manufacturer?: string; model?: string; variant?: string; caliber?: string; category?: string }) => void }) {

  const r = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);

  async function go(f: File | null) {

    if (!f) return; setBusy(true); setErr(null);

    try {

      const img = await fileToVisionBase64(f), res = await fetch("/api/trade-in/identify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ images: [img] }) });

      const txt = await res.text(); let d: { ok?: boolean; identity?: Record<string, string>; error?: string } = {};

      try { d = JSON.parse(txt); } catch { throw new Error(`Photo scan failed (${res.status}). Try a smaller photo.`); }

      if (!res.ok || !d?.ok || !d?.identity) throw new Error(d?.error || `Scan failed (${res.status})`);

      onDetected(d.identity);

    } catch (e) { setErr(e instanceof Error ? e.message : "Scan failed"); } finally { setBusy(false); if (r.current) r.current.value = ""; }

  }

  return (<div className="inline-flex flex-col items-start gap-1"><input ref={r} type="file" accept="image/*" className="hidden" onChange={(e) => void go(e.target.files?.[0] ?? null)} /><button type="button" disabled={busy} onClick={() => r.current?.click()} className="rounded-md border border-desk-accent/50 bg-desk-accent/10 px-2.5 py-2 text-xs font-medium text-desk-accent hover:bg-desk-accent/20 disabled:opacity-50">{busy ? "Scanning…" : "Scan Photo (AI)"}</button>{err && <span className="text-[11px] text-desk-nogo">{err}</span>}</div>);

}

