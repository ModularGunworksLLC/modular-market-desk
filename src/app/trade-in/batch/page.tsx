
"use client";

import { useEffect, useState } from "react";

import { OaCatalogPickers } from "@/components/desk/OaCatalogPickers";
import { PhotoAiButton } from "@/components/desk/PhotoAiButton";

import { UpcCameraScanner } from "@/components/desk/UpcCameraScanner";

import { usd } from "@/lib/format";

type BatchItem = { id: string; manufacturer: string; model: string; caliber: string; serialNumber: string; fmvMedian: number; offerP25: number };

export default function TradeInBatchPage() {

  const [items, setItems] = useState<BatchItem[]>([]), [mfr, setMfr] = useState(""), [mdl, setMdl] = useState(""), [cal, setCal] = useState(""), [sn, setSn] = useState(""), [gbaIds, setGbaIds] = useState<{m?:number;c?:number}>({}), [resetKey, setResetKey] = useState(0), [manual, setManual] = useState(false);

  const [name, setName] = useState(""), [email, setEmail] = useState(""), [phone, setPhone] = useState(""), [notes, setNotes] = useState(""), [busy, setBusy] = useState(false), [msg, setMsg] = useState<string | null>(null);

  useEffect(() => { try { const raw = localStorage.getItem("mgw_trade_in_batch"); if (raw) setItems(JSON.parse(raw)); } catch {} }, []);

  function save(next: BatchItem[]) { setItems(next); localStorage.setItem("mgw_trade_in_batch", JSON.stringify(next)); }


  async function addGun() {

    if (!mfr.trim() || !mdl.trim()) return;

    setBusy(true);

    try {

      const r = await fetch("/api/trade-in/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ manufacturer: mfr, model: mdl, caliber: cal, gbaModelId: gbaIds.m, gbaCaliberId: gbaIds.c }) });

      let d = await r.json(); if (!(d.fmvMedian > 0) && cal.trim()) { const r2 = await fetch("/api/trade-in/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ manufacturer: mfr, model: mdl }) }); d = await r2.json(); }

      save([...items, { id: crypto.randomUUID(), manufacturer: mfr.trim(), model: mdl.trim(), caliber: cal.trim(), serialNumber: sn.trim(), fmvMedian: d.fmvMedian ?? d.estimateP25 ?? 0, offerP25: d.fmvLow ? Math.round(d.fmvLow * 0.78) : (d.estimateP25 ?? 0) }]);

      setMfr(""); setMdl(""); setCal(""); setSn(""); setGbaIds({}); setResetKey((k)=>k+1);

    } finally { setBusy(false); }

  }

  async function lookupUpc(upc: string) {

    const r = await fetch(`/api/upc/lookup?upc=${encodeURIComponent(upc)}`); const d = await r.json();

    if (d?.manufacturer) setMfr(d.manufacturer); if (d?.model) setMdl(d.model); if (d?.caliber) setCal(d.caliber);

  }


  async function submitBatch() {

    setBusy(true); setMsg(null);

    try {

      const r = await fetch("/api/trade-in/batch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ customerName: name, customerEmail: email, customerPhone: phone, notes, items }) });

      const d = await r.json();

      if (!r.ok) { setMsg(d.error || "Submit failed"); return; }

      save([]); setMsg(`Submitted ${d.count} firearms (${d.batchTag}) to Modular Gunworks Trade-In Inbox!`);

    } finally { setBusy(false); }

  }

  const totFmv = items.reduce((a, b) => a + (b.fmvMedian || 0), 0), totOffer = items.reduce((a, b) => a + (b.offerP25 || 0), 0);

  return (<main className="mx-auto max-w-5xl space-y-5 px-4 py-6">

    <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-xl font-semibold text-desk-text">Multi-Gun Trade-In Batch</h1><div className="flex gap-2"><UpcCameraScanner onDetected={(c) => void lookupUpc(c)} /><PhotoAiButton onDetected={(id) => { if (id.manufacturer) setMfr(id.manufacturer); setMdl([id.model, id.variant].filter(Boolean).join(" ")); if (id.caliber) setCal(id.caliber); }} /></div></div>

    <div className="panel space-y-3">{!manual && <OaCatalogPickers condition="used" resetKey={resetKey} onPick={(sel)=>{setMfr(sel.manufacturer);setMdl(sel.model);setCal(sel.caliber);setGbaIds({m:sel.modelId,c:sel.caliberId});}} />}<div className="grid gap-2 sm:grid-cols-5">{manual && <><input placeholder="Make *" value={mfr} onChange={(e) => setMfr(e.target.value)} className="field-input" /><input placeholder="Model *" value={mdl} onChange={(e) => setMdl(e.target.value)} className="field-input" /><input placeholder="Caliber" value={cal} onChange={(e) => setCal(e.target.value)} className="field-input" /></>}<input placeholder="Serial # (optional)" value={sn} onChange={(e) => setSn(e.target.value)} className={`field-input ${!manual ? "sm:col-span-3" : ""}`} /><button type="button" disabled={busy || !mfr.trim() || !mdl.trim()} onClick={() => void addGun()} className="rounded bg-desk-accent px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{busy ? "Pricing…" : "+ Add Firearm"}</button><button type="button" onClick={()=>setManual((v)=>!v)} className="text-left text-[11px] text-desk-muted underline">{manual ? "Use catalog picker" : "Not in list? Type manually"}</button></div></div>

    <div className="panel space-y-2"><div className="flex justify-between text-xs font-semibold text-desk-muted"><span>Batch Firearms ({items.length})</span><span>Total Est. FMV: {usd(totFmv)} · Total Est. MGW Offer: <strong className="text-emerald-400">{usd(totOffer)}</strong></span></div>

      {items.map((it) => (<div key={it.id} className="flex items-center justify-between rounded border border-desk-border bg-desk-bg px-3 py-2 text-xs"><div><strong className="text-desk-text">{it.manufacturer} {it.model}</strong> <span className="text-desk-muted">{it.caliber} {it.serialNumber && `· SN: ${it.serialNumber}`}</span></div><div className="flex items-center gap-3"><span>FMV: {usd(it.fmvMedian)}</span><span className="text-emerald-400">Offer: {usd(it.offerP25)}</span><button type="button" onClick={() => save(items.filter((x) => x.id !== it.id))} className="text-red-400">✕</button></div></div>))}

    </div>

    <div className="panel grid gap-3 sm:grid-cols-4"><input placeholder="Your Name *" value={name} onChange={(e) => setName(e.target.value)} className="field-input" /><input type="email" placeholder="Your Email *" value={email} onChange={(e) => setEmail(e.target.value)} className="field-input" /><input placeholder="Phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="field-input" /><input placeholder="Bundle Notes" value={notes} onChange={(e) => setNotes(e.target.value)} className="field-input" /><button type="button" disabled={busy || !items.length} onClick={() => void submitBatch()} className="sm:col-span-4 rounded bg-emerald-600 py-2 text-xs font-semibold text-white">Submit Trade-In Bundle to Modular Gunworks</button>{msg && <p className="sm:col-span-4 text-xs text-emerald-400">{msg}</p>}</div>

  </main>);

}

