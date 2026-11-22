
"use client";

import { FormEvent, useEffect, useState } from "react";

type U = { id: string; email: string; name: string; firstName: string; lastName: string; phone: string; company: string; notes: string; role: "admin" | "pro" | "user"; status: "pending" | "active" | "disabled"; created_at: string; isOwner?: boolean };

export default function AdminUsersPage() {

  const [users, setUsers] = useState<U[]>([]), [firstName, setFirstName] = useState(""), [lastName, setLastName] = useState(""), [email, setEmail] = useState(""), [pw, setPw] = useState(""), [role, setRole] = useState<"admin" | "pro" | "user">("user"), [msg, setMsg] = useState<string | null>(null), [sel, setSel] = useState<U | null>(null);


  async function load() { const r = await fetch("/api/admin/users"); if (r.ok) { const d = await r.json(); setUsers(d.users ?? []); } }

  useEffect(() => { void load(); }, []);

  async function create(e: FormEvent) {

    e.preventDefault(); setMsg(null);

    const r = await fetch("/api/admin/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "create", firstName, lastName, email, password: pw, role }) });

    const d = await r.json(); if (!r.ok) { setMsg(d.error || "Failed"); return; }

    setUsers(d.users ?? []); setFirstName(""); setLastName(""); setEmail(""); setPw(""); setMsg("Account created.");

  }


  async function act(id: string, patch: Record<string, string>) {

    const r = await fetch("/api/admin/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...patch }) });

    if (r.ok) { const d = await r.json(); setUsers(d.users ?? []); if (sel?.id === id) { const u = (d.users ?? []).find((x: U) => x.id === id); setSel(u ?? null); } setMsg("Saved."); }

  }

  return (<main className="mx-auto max-w-5xl space-y-6 px-4 py-6">

    <h1 className="text-xl font-semibold text-desk-text">Users &amp; Customer Access</h1>

    <form onSubmit={create} autoComplete="off" className="panel grid gap-3 sm:grid-cols-6">

      <input required placeholder="First name" value={firstName} onChange={(e) => setFirstName(e.target.value)} className="field-input" />

      <input required placeholder="Last name" value={lastName} onChange={(e) => setLastName(e.target.value)} className="field-input" />

      <input required type="email" readOnly onFocus={(e) => e.currentTarget.removeAttribute("readOnly")} placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="field-input" />

      <input required type="password" readOnly onFocus={(e) => e.currentTarget.removeAttribute("readOnly")} placeholder="Temp password" value={pw} onChange={(e) => setPw(e.target.value)} className="field-input" />

      <select value={role} onChange={(e) => setRole(e.target.value as "admin" | "pro" | "user")} className="field-input"><option value="user">Tier 1 (Basic)</option><option value="pro">Tier 2 (Pro)</option><option value="admin">Employee (Admin)</option></select>

      <button type="submit" className="rounded bg-desk-accent px-3 py-2 text-xs font-semibold text-white">+ Create User</button>

      {msg && <p className="sm:col-span-6 text-xs text-emerald-400">{msg}</p>}

    </form>


    {sel && (<div className="panel space-y-3 border-desk-accent/50">

      <div className="flex items-center justify-between"><h2 className="text-sm font-semibold text-desk-text">User Profile: {sel.firstName} {sel.lastName}</h2><button type="button" onClick={() => setSel(null)} className="text-xs text-desk-muted hover:text-desk-text">Close ✕</button></div>

      <div className="grid gap-3 sm:grid-cols-3 text-xs">

        <label className="space-y-1"><span className="text-desk-muted">First Name</span><input value={sel.firstName} onChange={(e) => setSel({ ...sel, firstName: e.target.value })} className="field-input" /></label>

        <label className="space-y-1"><span className="text-desk-muted">Last Name</span><input value={sel.lastName} onChange={(e) => setSel({ ...sel, lastName: e.target.value })} className="field-input" /></label>

        <label className="space-y-1"><span className="text-desk-muted">Email (Login)</span><input type="email" value={sel.email} onChange={(e) => setSel({ ...sel, email: e.target.value })} className="field-input" /></label>

        <label className="space-y-1"><span className="text-desk-muted">Phone</span><input value={sel.phone} onChange={(e) => setSel({ ...sel, phone: e.target.value })} className="field-input" /></label>

        <label className="space-y-1"><span className="text-desk-muted">Company / FFL</span><input value={sel.company} onChange={(e) => setSel({ ...sel, company: e.target.value })} className="field-input" /></label>

        <div className="space-y-1"><span className="text-desk-muted">Joined</span><p className="py-2 font-mono text-desk-text">{sel.created_at?.slice(0, 10)}</p></div>

        <label className="space-y-1 sm:col-span-3"><span className="text-desk-muted">Admin Notes</span><input value={sel.notes} onChange={(e) => setSel({ ...sel, notes: e.target.value })} placeholder="Internal notes, subscription tier notes, FFL info…" className="field-input" /></label>

      </div>

      <div className="flex justify-end"><button type="button" onClick={() => void act(sel.id, { firstName: sel.firstName, lastName: sel.lastName, email: sel.email, phone: sel.phone, company: sel.company, notes: sel.notes })} className="rounded bg-desk-accent px-3 py-1.5 text-xs font-semibold text-white">Save Profile</button></div>

    </div>)}

    <div className="panel overflow-x-auto"><table className="w-full text-left text-xs">

      <thead><tr className="border-b border-desk-border text-desk-muted"><th className="py-2">Name</th><th>Email</th><th>Company / Phone</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>

      <tbody>{users.map((u) => (<tr key={u.id} onClick={() => setSel(u)} className={`cursor-pointer border-b border-desk-border/50 hover:bg-desk-bg/60 ${sel?.id === u.id ? "bg-desk-bg/80" : ""}`}>

        <td className="py-2 font-medium text-desk-accent underline-offset-2 hover:underline">{u.firstName} {u.lastName}</td><td>{u.email}</td><td className="text-desk-muted">{[u.company, u.phone].filter(Boolean).join(" · ") || "—"}</td>

        <td onClick={(e) => e.stopPropagation()}>{u.isOwner ? <span className="rounded bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-300">Master Admin</span> : <select value={u.role} onChange={(e) => void act(u.id, { role: e.target.value })} className="rounded border border-desk-border bg-desk-bg px-1.5 py-1"><option value="user">Tier 1 (Basic)</option><option value="pro">Tier 2 (Pro)</option><option value="admin">Employee (Admin)</option></select>}</td>

        <td><span className={`rounded px-1.5 py-0.5 ${u.status === "active" ? "bg-emerald-500/20 text-emerald-300" : u.status === "pending" ? "bg-amber-500/20 text-amber-300" : "bg-red-500/20 text-red-300"}`}>{u.status}</span></td>

        <td onClick={(e) => e.stopPropagation()} className="flex flex-wrap gap-1.5 py-2">{u.isOwner ? <span className="text-[11px] text-desk-muted">Protected</span> : <>

          {u.status !== "active" && <button type="button" onClick={() => void act(u.id, { status: "active" })} className="rounded bg-emerald-600 px-2 py-1 text-white">Approve</button>}

          {u.status !== "disabled" && <button type="button" onClick={() => void act(u.id, { status: "disabled" })} className="rounded border border-desk-border px-2 py-1 text-desk-muted">Disable</button>}

          <button type="button" onClick={() => { const p = prompt("New password (6+ chars):"); if (p && p.length >= 6) void act(u.id, { password: p }); }} className="rounded border border-desk-border px-2 py-1 text-desk-text">Reset PW</button>

        </>}</td>

      </tr>))}</tbody>

    </table></div>

  </main>);

}

