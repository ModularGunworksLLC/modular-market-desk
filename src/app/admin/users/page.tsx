
"use client";

import { FormEvent, useEffect, useState } from "react";

type U = { id: string; email: string; name: string; phone: string; role: "admin" | "user"; status: "pending" | "active" | "disabled"; created_at: string };

export default function AdminUsersPage() {

  const [users, setUsers] = useState<U[]>([]), [name, setName] = useState(""), [email, setEmail] = useState(""), [pw, setPw] = useState(""), [role, setRole] = useState<"admin" | "user">("admin"), [msg, setMsg] = useState<string | null>(null);

  async function load() { const r = await fetch("/api/admin/users"); if (r.ok) { const d = await r.json(); setUsers(d.users ?? []); } }

  useEffect(() => { void load(); }, []);


  async function create(e: FormEvent) {

    e.preventDefault(); setMsg(null);

    const r = await fetch("/api/admin/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "create", name, email, password: pw, role }) });

    const d = await r.json(); if (!r.ok) { setMsg(d.error || "Failed"); return; }

    setUsers(d.users ?? []); setName(""); setEmail(""); setPw(""); setMsg("Account created.");

  }

  async function act(id: string, patch: Record<string, string>) {

    const r = await fetch("/api/admin/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...patch }) });

    if (r.ok) { const d = await r.json(); setUsers(d.users ?? []); }

  }


  return (<main className="mx-auto max-w-5xl space-y-6 px-4 py-6">

    <h1 className="text-xl font-semibold text-desk-text">Users &amp; Customer Access</h1>

    <form onSubmit={create} className="panel grid gap-3 sm:grid-cols-5">

      <input required placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} className="field-input" />

      <input required type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="field-input" />

      <input required type="password" placeholder="Temp password" value={pw} onChange={(e) => setPw(e.target.value)} className="field-input" />

      <select value={role} onChange={(e) => setRole(e.target.value as "admin" | "user")} className="field-input"><option value="admin">Employee (Admin)</option><option value="user">Customer (User)</option></select>

      <button type="submit" className="rounded bg-desk-accent px-3 py-2 text-xs font-semibold text-white">+ Create User</button>

      {msg && <p className="sm:col-span-5 text-xs text-emerald-400">{msg}</p>}

    </form>

    <div className="panel overflow-x-auto"><table className="w-full text-left text-xs">

      <thead><tr className="border-b border-desk-border text-desk-muted"><th className="py-2">Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead>

      <tbody>{users.map((u) => (<tr key={u.id} className="border-b border-desk-border/50">

        <td className="py-2 font-medium text-desk-text">{u.name}</td><td>{u.email}</td>

        <td><select value={u.role} onChange={(e) => void act(u.id, { role: e.target.value })} className="rounded border border-desk-border bg-desk-bg px-1.5 py-1"><option value="user">Tier 1 (Basic)</option><option value="pro">Tier 2 (Pro)</option><option value="admin">Employee (Admin)</option></select></td>

        <td><span className={`rounded px-1.5 py-0.5 ${u.status === "active" ? "bg-emerald-500/20 text-emerald-300" : u.status === "pending" ? "bg-amber-500/20 text-amber-300" : "bg-red-500/20 text-red-300"}`}>{u.status}</span></td>

        <td className="flex flex-wrap gap-1.5 py-2">

          {u.status !== "active" && <button type="button" onClick={() => void act(u.id, { status: "active" })} className="rounded bg-emerald-600 px-2 py-1 text-white">Approve</button>}

          {u.status !== "disabled" && <button type="button" onClick={() => void act(u.id, { status: "disabled" })} className="rounded border border-desk-border px-2 py-1 text-desk-muted">Disable</button>}

          <button type="button" onClick={() => { const p = prompt("New password (6+ chars):"); if (p && p.length >= 6) void act(u.id, { password: p }); }} className="rounded border border-desk-border px-2 py-1 text-desk-text">Reset PW</button>

        </td>

      </tr>))}</tbody>

    </table></div>

  </main>);

}

