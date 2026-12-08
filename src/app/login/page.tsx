
"use client";

import { useRouter, useSearchParams } from "next/navigation";

import Link from "next/link";
import { FormEvent, Suspense, useState } from "react";

function LoginForm() {

  const sp = useSearchParams(), router = useRouter(), next = sp.get("next") || "/";

  const [tab, setTab] = useState<"login" | "request" | "master">(sp.get("master") === "1" ? "master" : sp.get("tab") === "request" ? "request" : "login");

  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [firstName, setFirstName] = useState(""), [lastName, setLastName] = useState(""), [phone, setPhone] = useState(""), [company, setCompany] = useState(""), [secret, setSecret] = useState("");

  const [msg, setMsg] = useState<string | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);


  async function submit(e: FormEvent) {

    e.preventDefault(); setBusy(true); setErr(null); setMsg(null);

    try {

      const url = tab === "request" ? "/api/auth/request-access" : "/api/auth/login";

      const body = tab === "request" ? { firstName, lastName, email, phone, company, password } : tab === "master" ? { secret } : { email, password };

      const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

      const d = await res.json();

      if (!res.ok) { setErr(d.error || "Request failed"); return; }

      const dest = d.role === "user" ? (next.startsWith("/") && next !== "/" ? next : "/evaluate") : (next.startsWith("/") ? next : "/"); window.location.assign(dest); return;

    } catch (ex) { setErr(ex instanceof Error ? ex.message : "Error"); } finally { setBusy(false); }

  }


  return (<main className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-4 py-10">

    <h1 className="font-mono text-2xl font-semibold text-desk-text">MGW Market Desk</h1>

    {tab !== "master" && (<div className="mt-4 flex gap-1 rounded-md border border-desk-border bg-desk-panel p-1 text-xs">

      {(["login", "request"] as const).map((t) => <button key={t} type="button" onClick={() => { setTab(t); setErr(null); }} className={`flex-1 rounded py-1.5 font-medium ${tab === t ? "bg-desk-accent text-white" : "text-desk-muted"}`}>{t === "login" ? "Sign In" : "Create Free Account"}</button>)}

    </div>)}

    <form onSubmit={submit} className="mt-4 space-y-3 rounded-lg border border-desk-border bg-desk-panel p-4">

      {tab === "request" && <><div className="grid grid-cols-2 gap-2"><input required placeholder="First name *" value={firstName} onChange={(e) => setFirstName(e.target.value)} className="field-input" /><input required placeholder="Last name *" value={lastName} onChange={(e) => setLastName(e.target.value)} className="field-input" /></div><input placeholder="Phone (optional)" value={phone} onChange={(e) => setPhone(e.target.value)} className="field-input" /><input placeholder="Company / FFL (optional)" value={company} onChange={(e) => setCompany(e.target.value)} className="field-input" /></>}

      {tab !== "master" ? <><input required type="email" name="email" placeholder="Email *" value={email} onChange={(e) => setEmail(e.target.value)} className="field-input" /><input required type="password" name="password" placeholder="Password (6+ chars) *" value={password} onChange={(e) => setPassword(e.target.value)} className="field-input" /></> : <input required type="password" placeholder="Master desk key" value={secret} onChange={(e) => setSecret(e.target.value)} className="field-input font-mono" />}

      {err && <p className="text-xs text-desk-nogo">{err}</p>}

      {msg && <p className="text-xs text-emerald-400">{msg}</p>}

      <button type="submit" disabled={busy} className="w-full rounded bg-desk-accent py-2 text-sm font-semibold text-white">{busy ? "Please wait…" : tab === "request" ? "Submit Request" : "Sign In"}</button>

    </form>
    <div className="mt-4 text-center"><Link href="/" className="text-xs font-semibold text-slate-600 hover:text-[#9E1B1B]">&larr; Back to Home</Link></div>

      </main>);
}
export default function LoginPage() { return <Suspense><LoginForm /></Suspense>; }
