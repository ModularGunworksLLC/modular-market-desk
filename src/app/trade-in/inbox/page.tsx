
"use client";

import Link from "next/link";

import { useCallback, useEffect, useState } from "react";

type Item = { id: string; status: string; manufacturer: string; model: string; caliber?: string | null; serialNumber: string; customerName: string; customerEmail: string; customerPhone: string; estimateP25: number | null; estimateLabel: string | null; notes: string | null; rejectionReason?: string | null; dealerOffer?: number | null; createdAt: string | Date };

type Photo = { id: string; originalName: string; thumbName: string | null };


export default function TradeInInboxPage() {

  const [items, setItems] = useState<Item[]>([]), [selected, setSelected] = useState<Item | null>(null), [photos, setPhotos] = useState<Photo[]>([]);

  const [editing, setEditing] = useState(false), [draft, setDraft] = useState<Record<string, string>>({}), [offerAmt, setOfferAmt] = useState("");

  const [rejectReason, setRejectReason] = useState(""), [showReject, setShowReject] = useState(false), [emailCust, setEmailCust] = useState(true);

  const [closedPrice, setClosedPrice] = useState(""), [notice, setNotice] = useState<string | null>(null), [error, setError] = useState<string | null>(null);

  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);


  const load = useCallback(async () => {

    setLoading(true); setError(null);

    try { const r = await fetch("/api/trade-in/requests"); const d = (await r.json()) as { items?: Item[]; error?: string }; if (!r.ok) setError(d.error || "Failed"); else setItems(d.items || []); }

    catch (e) { setError(e instanceof Error ? e.message : "Failed"); } finally { setLoading(false); }

  }, []);

  async function openDetail(id: string) {

    setError(null); setNotice(null); setEditing(false); setShowReject(false);

    const r = await fetch(`/api/trade-in/requests/${id}`); const d = (await r.json()) as { item?: Item; photos?: Photo[]; error?: string };

    if (!r.ok || !d.item) { setError(d.error || "Not found"); return; }

    const it = d.item; setSelected(it); setPhotos(d.photos || []); setClosedPrice(""); setOfferAmt(it.dealerOffer != null ? String(it.dealerOffer) : ""); setRejectReason(it.rejectionReason || "");

    setDraft({ manufacturer: it.manufacturer, model: it.model, caliber: it.caliber || "", serialNumber: it.serialNumber, customerName: it.customerName, customerEmail: it.customerEmail, customerPhone: it.customerPhone, estimateP25: it.estimateP25 != null ? String(it.estimateP25) : "", notes: it.notes || "" });

  }

  useEffect(() => { void load(); const id = new URLSearchParams(window.location.search).get("id"); if (id) void openDetail(id); }, [load]);


  async function saveEdit() {

    if (!selected) return; setBusy(true); setError(null);

    const r = await fetch(`/api/trade-in/requests/${selected.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });

    const d = (await r.json()) as { item?: Item; error?: string }; setBusy(false);

    if (!r.ok || !d.item) { setError(d.error || "Save failed"); return; }

    setSelected(d.item); setEditing(false); setNotice("Request updated."); void load();

  }

  async function updateStatus(status: "handled" | "rejected" | "submitted", withClosed = false) {

    if (!selected) return; setBusy(true); setError(null);

    const body: Record<string, unknown> = { status, sendCustomerEmail: status !== "submitted" && emailCust };

    if (status === "rejected") body.rejectionReason = rejectReason.trim();

    if (status === "handled" && offerAmt.trim()) body.dealerOffer = Number(offerAmt);

    if (withClosed && Number(closedPrice) > 0) body.closedSalePrice = Number(closedPrice);

    const r = await fetch(`/api/trade-in/requests/${selected.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

    const d = (await r.json()) as { item?: Item; emailSent?: boolean; emailError?: string; loggedComp?: boolean; error?: string }; setBusy(false);

    if (!r.ok || !d.item) { setError(d.error || "Update failed"); return; }

    setSelected(d.item); setShowReject(false);

    setNotice([`Status: ${status}`, d.loggedComp ? "logged closed sale" : null, d.emailSent ? "emailed customer" : d.emailError ? `email note: ${d.emailError}` : null].filter(Boolean).join(" · "));

    void load();

  }

  async function deleteItem() {

    if (!selected || !window.confirm(`Delete ${selected.manufacturer} ${selected.model}?`)) return;

    setBusy(true); const r = await fetch(`/api/trade-in/requests/${selected.id}`, { method: "DELETE" }); setBusy(false);

    if (r.ok) { setSelected(null); setPhotos([]); setNotice("Deleted."); void load(); }

  }


  return (<main className="mx-auto max-w-[1200px] px-4 py-6">

    <div className="flex flex-wrap items-end justify-between gap-3">

      <div><h1 className="text-xl font-semibold text-desk-text">Trade-in inbox</h1><p className="text-sm text-desk-muted">Edit, send offers, or reject with automated customer emails.</p></div>

      <div className="flex flex-wrap gap-2"><button type="button" onClick={() => { void navigator.clipboard.writeText(window.location.origin + "/trade-in"); setNotice("Copied link!"); }} className="rounded border border-desk-accent/50 bg-desk-accent/10 px-3 py-1.5 text-xs font-medium text-desk-accent">Copy Customer Link</button><a href="/trade-in" target="_blank" rel="noreferrer" className="rounded border border-desk-border bg-desk-panel2 px-3 py-1.5 text-xs text-desk-text">Open Form ↗</a><button type="button" onClick={() => void load()} className="rounded border border-desk-border px-3 py-1.5 text-xs text-desk-text">Refresh</button></div>

    </div>

    {error && <p className="mt-3 text-sm text-desk-nogo">{error}</p>}

    {notice && <p className="mt-3 text-sm text-emerald-400">{notice}</p>}

    {loading && <p className="mt-4 text-sm text-desk-muted">Loading…</p>}


    <div className="mt-4 grid gap-4 lg:grid-cols-2">

      <div className="overflow-hidden rounded border border-desk-border"><table className="w-full text-left text-xs">

        <thead className="bg-desk-panel2 text-desk-muted"><tr><th className="px-2 py-2">When</th><th className="px-2 py-2">Firearm</th><th className="px-2 py-2">Est.</th><th className="px-2 py-2">Status</th></tr></thead>

        <tbody>{items.map((it) => (<tr key={it.id} onClick={() => void openDetail(it.id)} className={`cursor-pointer border-t border-desk-border hover:bg-desk-panel2 ${selected?.id === it.id ? "bg-desk-accent/10" : ""}`}>

          <td className="px-2 py-2 font-mono text-desk-muted">{new Date(it.createdAt).toLocaleDateString()}</td>

          <td className="px-2 py-2 text-desk-text">{it.manufacturer} {it.model}<div className="text-desk-muted">{it.customerName}</div></td>

          <td className="px-2 py-2 font-mono text-desk-text">{it.estimateP25 != null ? `$${it.estimateP25.toFixed(0)}` : "—"}</td>

          <td className="px-2 py-2"><span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${it.status === "rejected" ? "bg-red-500/20 text-red-300" : it.status === "handled" ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/20 text-amber-300"}`}>{it.status}</span></td>

        </tr>))}

        {!loading && items.length === 0 && <tr><td colSpan={4} className="px-2 py-6 text-center text-desk-muted">No requests yet.</td></tr>}</tbody>

      </table></div>


      <div className="rounded border border-desk-border bg-desk-panel p-4">{!selected ? <p className="text-sm text-desk-muted">Select a request.</p> : (<div className="space-y-3 text-sm">

        <div className="flex flex-wrap items-start justify-between gap-2">

          <div><h2 className="text-base font-semibold text-desk-text">{selected.manufacturer} {selected.model}{selected.caliber ? ` (${selected.caliber})` : ""}</h2><p className="font-mono text-xs text-desk-muted">SN {selected.serialNumber}</p></div>

          <div className="flex flex-wrap gap-1.5"><button type="button" onClick={() => setEditing(!editing)} className="rounded border border-desk-border px-2.5 py-1 text-xs text-desk-text">{editing ? "Cancel" : "Edit"}</button><button type="button" onClick={() => setShowReject(!showReject)} className="rounded border border-red-500/50 bg-red-500/10 px-2.5 py-1 text-xs font-medium text-red-300">Reject</button><button type="button" onClick={() => void deleteItem()} className="rounded border border-desk-border px-2.5 py-1 text-xs text-desk-muted hover:text-red-300">Delete</button></div>

        </div>

        {editing && (<div className="grid grid-cols-2 gap-2 rounded border border-desk-border bg-desk-panel2 p-3 text-xs">

          {(["manufacturer", "model", "caliber", "serialNumber", "customerName", "customerEmail", "customerPhone", "estimateP25"] as const).map((k) => (<input key={k} value={draft[k] ?? ""} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} placeholder={k} className="rounded border border-desk-border bg-desk-bg px-2 py-1 text-desk-text" />))}

          <textarea value={draft.notes ?? ""} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} placeholder="Notes" className="col-span-2 rounded border border-desk-border bg-desk-bg px-2 py-1 text-desk-text" rows={2} />

          <button type="button" disabled={busy} onClick={() => void saveEdit()} className="col-span-2 rounded bg-desk-accent px-3 py-1.5 font-medium text-white">Save Changes</button>

        </div>)}

        {showReject && (<div className="space-y-2 rounded border border-red-500/40 bg-red-500/10 p-3 text-xs">

          <p className="font-medium text-red-200">Reject Request &amp; Email Customer</p>

          <select value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} className="w-full rounded border border-desk-border bg-desk-bg px-2 py-1 text-desk-text"><option value="">Quick reason or type below…</option><option value="Outside our current buying / trade-in inventory criteria.">Outside buying criteria</option><option value="Missing required photos or serial details.">Missing photos / serial details</option><option value="Currently overstocked locally.">Overstocked locally</option></select>

          <input value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Rejection reason (included in email)…" className="w-full rounded border border-desk-border bg-desk-bg px-2 py-1 text-desk-text" />

          <label className="flex items-center gap-2 text-desk-text"><input type="checkbox" checked={emailCust} onChange={(e) => setEmailCust(e.target.checked)} /> Auto-email {selected.customerEmail}</label>

          <button type="button" disabled={busy} onClick={() => void updateStatus("rejected")} className="rounded bg-red-600 px-3 py-1.5 font-medium text-white">Confirm Reject</button>

        </div>)}

        <div className="rounded border border-desk-border bg-desk-panel2 p-2.5 text-xs space-y-2">

          <div className="font-medium text-desk-text">Dealer Offer / Handle &amp; Closed Sale</div>

          <div className="flex flex-wrap gap-2"><input value={offerAmt} onChange={(e) => setOfferAmt(e.target.value)} placeholder="Dealer offer $" className="w-32 rounded border border-desk-border bg-desk-bg px-2 py-1 text-desk-text" /><input value={closedPrice} onChange={(e) => setClosedPrice(e.target.value)} placeholder="Closed resale $" className="w-32 rounded border border-desk-border bg-desk-bg px-2 py-1 text-desk-text" /><button type="button" disabled={busy} onClick={() => void updateStatus("handled", Boolean(closedPrice))} className="rounded bg-desk-accent px-3 py-1 font-medium text-white">{offerAmt ? "Send Offer & Handle" : "Mark Handled"}</button></div>

          <label className="flex items-center gap-2 text-desk-muted"><input type="checkbox" checked={emailCust} onChange={(e) => setEmailCust(e.target.checked)} /> Auto-email update to {selected.customerEmail}</label>

        </div>

        <p className="font-mono text-xs text-desk-text">{selected.estimateLabel || (selected.estimateP25 != null ? `Ceiling ~$${selected.estimateP25.toFixed(2)}` : "No estimate")}{selected.dealerOffer ? ` · Offer: $${selected.dealerOffer.toFixed(2)}` : ""}</p>

        {selected.rejectionReason && <p className="text-xs text-red-300">Rejection reason: {selected.rejectionReason}</p>}

        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs"><dt className="text-desk-muted">Customer</dt><dd className="text-desk-text">{selected.customerName} · <a className="underline" href={`mailto:${selected.customerEmail}`}>{selected.customerEmail}</a> · <a className="underline" href={`tel:${selected.customerPhone}`}>{selected.customerPhone}</a></dd>{selected.notes && <><dt className="text-desk-muted">Notes</dt><dd className="text-desk-text">{selected.notes}</dd></>}</dl>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{photos.map((p) => (<a key={p.id} href={`/api/trade-in/requests/${selected.id}/photos/${p.id}`} target="_blank" rel="noreferrer" className="block overflow-hidden rounded border border-desk-border">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={`/api/trade-in/requests/${selected.id}/photos/${p.id}?thumb=1`} alt={p.originalName} className="h-28 w-full object-cover" /></a>))}</div>

        <Link href="/trade-in" className="inline-block text-xs text-desk-muted underline">Open public form</Link>

      </div>)}</div>

    </div>

  </main>);

}

