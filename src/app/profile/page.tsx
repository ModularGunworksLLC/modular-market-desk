
"use client";

import { FormEvent, useEffect, useState } from "react";

type Prof = { email: string; firstName: string; lastName: string; phone: string; company: string; role: "admin" | "pro" | "user"; isOwner?: boolean };

export default function ProfilePage() {

  const [p, setP] = useState<Prof | null>(null), [role, setRole] = useState<"admin" | "pro" | "user">("user"), [pw, setPw] = useState(""), [msg, setMsg] = useState<string | null>(null), [err, setErr] = useState<string | null>(null);

  useEffect(() => { fetch("/api/auth/profile").then((r) => r.json()).then((d) => { setRole(d.role || "user"); if (d.user) setP(d.user); }); }, []);

  async function save(e: FormEvent) {

    e.preventDefault(); if (!p) return; setMsg(null); setErr(null);

    const r = await fetch("/api/auth/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...p, password: pw || undefined }) });

    const d = await r.json(); if (!r.ok) { setErr(d.error || "Save failed"); return; }

    setP(d.user); setPw(""); setMsg("Profile updated.");

  }


  const tierLabel = p?.isOwner ? "Master Admin (Owner)" : role === "admin" ? "Staff Admin" : role === "pro" ? "Tier 2 · Pro Plan" : "Tier 1 · Free Plan";

  return (<main className="mx-auto max-w-2xl space-y-6 px-4 py-6">

    <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-xl font-semibold text-desk-text">My Account &amp; Profile</h1><span className="rounded-full border border-desk-accent/40 bg-desk-accent/15 px-3 py-1 text-xs font-semibold text-desk-text">{tierLabel}</span></div>

    {role === "user" && (<div className="panel border-amber-500/40 bg-amber-500/5 text-xs"><p className="font-semibold text-amber-300">Unlock Pro Market Intelligence (Tier 2)</p><p className="mt-1 text-desk-muted">Upgrade to Pro for full Market Trends Dashboard, Auction Batch CSV bid calculators, and advanced analytics. Contact Modular Gunworks to upgrade your account.</p></div>)}

    {p ? (<form onSubmit={save} className="panel space-y-4 text-xs">

      <div className="grid gap-3 sm:grid-cols-2">

        <label className="space-y-1"><span className="text-desk-muted">First Name</span><input required value={p.firstName} onChange={(e) => setP({ ...p, firstName: e.target.value })} className="field-input" /></label>

        <label className="space-y-1"><span className="text-desk-muted">Last Name</span><input required value={p.lastName} onChange={(e) => setP({ ...p, lastName: e.target.value })} className="field-input" /></label>

        <label className="space-y-1"><span className="text-desk-muted">Email (Login)</span><input disabled value={p.email} className="field-input opacity-60" /></label>

        <label className="space-y-1"><span className="text-desk-muted">Phone</span><input value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} className="field-input" /></label>

        <label className="space-y-1 sm:col-span-2"><span className="text-desk-muted">Company / FFL Name</span><input value={p.company} onChange={(e) => setP({ ...p, company: e.target.value })} className="field-input" /></label>

        <label className="space-y-1 sm:col-span-2"><span className="text-desk-muted">New Password (leave blank to keep current)</span><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="6+ characters" className="field-input" /></label>

      </div>

      {err && <p className="text-desk-nogo">{err}</p>}{msg && <p className="text-emerald-400">{msg}</p>}

      <button type="submit" className="rounded bg-desk-accent px-4 py-2 font-semibold text-white">Save Changes</button>

    </form>) : <p className="text-xs text-desk-muted">Signed in via Master Key session.</p>}

  </main>);

}

