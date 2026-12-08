
"use client";



import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";



type CatalogVendor = {

  vendorName: string;

  rows: number;

};



type Org = {

  id: string;

  name: string;

  slug: string;

  fflNumber: string;

  contactEmail: string;

  phone: string;

  address: string;

  planTier: string;

  maxSeats: number;

  status: string;

  catalogRows?: number;

  catalogSummary?: CatalogVendor[];

};



type U = {

  id: string;

  email: string;

  name: string;

  firstName: string;

  lastName: string;

  phone: string;

  company: string;

  orgName: string;

  notes: string;

  role: "admin" | "pro" | "user";

  dealerId: string;

  orgRole: "super_admin" | "dealer_admin" | "dealer_staff";

  status: "pending" | "active" | "disabled";

  created_at: string;

  isOwner?: boolean;

  paypalPlan?: string;

  paidUntil?: string;

};



export default function AdminUsersPage() {
  const router = useRouter();

  const [users, setUsers] = useState<U[]>([]);

  const [orgs, setOrgs] = useState<Org[]>([]);

  const [viewerRole, setViewerRole] = useState("");

  const [loaded, setLoaded] = useState(false);

  const [myDealerId, setMyDealerId] = useState("");



  const [orgName, setOrgName] = useState("");


  const [editingOrg, setEditingOrg] = useState<Org | null>(null);



  const [firstName, setFirstName] = useState("");

  const [lastName, setLastName] = useState("");

  const [email, setEmail] = useState("");

  const [pw, setPw] = useState("");

  const [role, setRole] = useState<"admin" | "pro" | "user">("user");

  const [dealerId, setDealerId] = useState("");

  const [orgRole, setOrgRole] = useState<"super_admin" | "dealer_admin" | "dealer_staff">("dealer_staff");



  const [msg, setMsg] = useState<string | null>(null);

  const [err, setErr] = useState<string | null>(null);

  const [sel, setSel] = useState<U | null>(null);



  async function load() {
    const r = await fetch("/api/admin/users");
    if (r.status === 403 || r.status === 401) {
      router.replace("/evaluate");
      return;
    }
    if (!r.ok) {
      setLoaded(true);
      setErr("Could not load users.");
      return;
    }
    const d = await r.json();
    setUsers(d.users ?? []);
    const loadedOrgs: Org[] = d.orgs ?? [];
    setOrgs(loadedOrgs);
    const orgIds = new Set(loadedOrgs.map((o) => o.id));
    if (d.orgRole) setViewerRole(d.orgRole);
    if (d.dealerId) {
      setMyDealerId(d.dealerId);
    }
    setDealerId((prev) => {
      const preferred = (d.dealerId as string | undefined) || prev;
      return preferred && orgIds.has(preferred) ? preferred : "";
    });
    setEditingOrg((prev) => {
      if (d.orgRole === "dealer_admin" && loadedOrgs.length > 0) {
        const keep = prev && orgIds.has(prev.id) ? loadedOrgs.find((o) => o.id === prev.id) ?? loadedOrgs[0] : loadedOrgs[0];
        return keep ?? null;
      }
      if (prev && !orgIds.has(prev.id)) return null;
      return prev;
    });
    setSel((prev) => {
      if (!prev) return prev;
      if (prev.dealerId && !orgIds.has(prev.dealerId)) return { ...prev, dealerId: "" };
      return prev;
    });
    setLoaded(true);
  }



  useEffect(() => {

    void load();


  }, []);



  const isSuper = viewerRole === "super_admin";
  if (!loaded) {
    return <main className="mx-auto max-w-5xl px-4 py-6 text-xs text-desk-muted">Loading users…</main>;
  }
  if (!viewerRole) {
    return <main className="mx-auto max-w-5xl px-4 py-6 text-xs text-desk-muted">Redirecting…</main>;
  }




  async function createOrg(e: FormEvent) {

    e.preventDefault(); setMsg(null); setErr(null);

    const r = await fetch("/api/admin/orgs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: orgName }) });

    const d = await r.json(); if (!r.ok) { setErr(d.error || "Failed"); return; }

    setOrgs(d.orgs ?? []); setOrgName(""); setMsg("Dealer organization created.");

  }



  async function saveOrg(e: FormEvent) {

    e.preventDefault(); if (!editingOrg) return; setMsg(null); setErr(null);

    const r = await fetch("/api/admin/orgs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update", ...editingOrg }) });

    const d = await r.json(); if (!r.ok) { setErr(d.error || "Failed"); return; }

    setOrgs(d.orgs ?? []); const u = (d.orgs ?? []).find((x: Org) => x.id === editingOrg.id); if (u) setEditingOrg(u); setMsg("Company info updated.");

  }



  function fmtRows(n: number) {
    if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "")}k`;
    return String(n);
  }

  async function clearOrgCatalogs(org: Org) {
    const rows = org.catalogRows ?? 0;
    const vendors = (org.catalogSummary ?? []).length;
    if (!confirm(`Clear ALL store catalogs for "${org.name}"?\n\n${rows.toLocaleString()} rows across ${vendors} vendor(s). Platform wholesale is not touched.`)) return;
    setMsg(null); setErr(null);
    const r = await fetch("/api/admin/orgs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "clearCatalog", id: org.id }) });
    const d = await r.json();
    if (!r.ok) { setErr(d.error || "Failed to clear catalogs"); return; }
    setOrgs(d.orgs ?? []);
    if (editingOrg?.id === org.id) {
      const u = (d.orgs ?? []).find((x: Org) => x.id === org.id);
      if (u) setEditingOrg(u);
    }
    setMsg(`Cleared ${Number(d.deleted ?? rows).toLocaleString()} catalog rows for ${org.name}.`);
  }

  async function removeOrgVendor(org: Org, vendorName: string) {
    if (!confirm(`Remove vendor catalog "${vendorName}" for "${org.name}"?`)) return;
    setMsg(null); setErr(null);
    const q = new URLSearchParams({ vendor: vendorName, dealerId: org.id });
    const r = await fetch(`/api/catalogs/vendor?${q}`, { method: "DELETE" });
    const d = await r.json();
    if (!r.ok) { setErr(d.error || "Failed to remove vendor catalog"); return; }
    await load();
    setMsg(`Removed ${Number(d.deleted ?? 0).toLocaleString()} rows for ${vendorName}.`);
  }

  async function deleteOrganization(org: Org) {
    const rows = org.catalogRows ?? 0;
    const staff = users.filter((u) => u.dealerId === org.id).length;
    if (!confirm(`DELETE organization "${org.name}"?\n\nThis permanently removes:\n• ${staff} user account(s)\n• ${rows.toLocaleString()} catalog row(s)\n• the organization itself\n\nType-confirm is the next step.`)) return;
    const typed = window.prompt(`Type the organization name to confirm deletion:\n${org.name}`);
    if (typed !== org.name) { setErr("Delete cancelled — name did not match."); return; }
    setMsg(null); setErr(null);
    const r = await fetch("/api/admin/orgs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete", id: org.id }) });
    const d = await r.json();
    if (!r.ok) { setErr(d.error || "Failed to delete organization"); return; }
    setOrgs(d.orgs ?? []);
    if (d.users) setUsers(d.users);
    if (editingOrg?.id === org.id) setEditingOrg(null);
    if (dealerId === org.id) setDealerId("");
    setMsg(`Deleted ${org.name} (${Number(d.usersDeleted ?? staff)} users, ${Number(d.catalogRows ?? rows).toLocaleString()} catalog rows).`);
  }




  async function create(e: FormEvent) {

    e.preventDefault(); setMsg(null); setErr(null);

    const createDealerId = isSuper ? dealerId : myDealerId;
    if (createDealerId && !orgs.some((o) => o.id === createDealerId)) {
      setErr("That dealer organization no longer exists. Add a dealer org first, then create the user.");
      return;
    }
    const r = await fetch("/api/admin/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "create", firstName, lastName, email, password: pw, role: isSuper ? role : "pro", dealerId: createDealerId, orgRole: isSuper ? orgRole : "dealer_staff" }) });

    const d = await r.json(); if (!r.ok) { setErr(d.error || "Failed"); return; }

    setUsers(d.users ?? []); setFirstName(""); setLastName(""); setEmail(""); setPw(""); setMsg("Account created.");

  }



  async function act(id: string, patch: Record<string, string>) {

    setMsg(null); setErr(null);

    const r = await fetch("/api/admin/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...patch }) });

    const d = await r.json(); if (!r.ok) { setErr(d.error || "Failed"); return; }

    setUsers(d.users ?? []); if (sel?.id === id) setSel((d.users ?? []).find((x: U) => x.id === id) ?? null); setMsg("Saved.");

  }



  const activeOrg = isSuper ? editingOrg : (orgs[0] ?? null);

  const activeSeatsUsed = activeOrg ? users.filter((u) => u.dealerId === activeOrg.id && u.status !== "disabled").length : 0;


  return (

    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">

      <div className="flex flex-wrap items-center justify-between gap-2">

        <h1 className="text-xl font-semibold text-desk-text">

          {isSuper ? "Dealer Organizations, Users & Roles" : "Company Profile & Staff Management"}

        </h1>

        {!isSuper && activeOrg && (

          <span className="rounded-full border border-desk-border bg-desk-bg px-3 py-1 text-xs text-desk-muted">

            Staff: <strong className="text-desk-text">{activeSeatsUsed}</strong>

          </span>

        )}

      </div>



      {err && <div className="rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">{err}</div>}

      {msg && <div className="rounded border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">{msg}</div>}



      {isSuper && (

        <div className="panel space-y-3">

          <form onSubmit={createOrg} className="flex flex-wrap items-center gap-3">

            <span className="text-xs font-semibold text-desk-text">Dealer Orgs ({orgs.length}):</span>

            <input required placeholder="New Dealer / FFL Organization Name" value={orgName} onChange={(e) => setOrgName(e.target.value)} className="field-input max-w-xs" />

            <button type="submit" className="rounded bg-desk-accent px-3 py-2 text-xs font-semibold text-white">+ Add Dealer Org</button>

          </form>



          {orgs.length > 0 && (

            <div className="space-y-3 pt-1">

              {orgs.map((o) => {

                const used = users.filter((u) => u.dealerId === o.id && u.status !== "disabled").length;

                const rows = o.catalogRows ?? 0;

                const vendors = o.catalogSummary ?? [];

                return (

                  <div key={o.id} className={`rounded border px-3 py-2 space-y-2 ${editingOrg?.id === o.id ? "border-desk-accent bg-desk-accent/10" : "border-desk-border bg-desk-bg"}`}>

                    <div className="flex flex-wrap items-center gap-2">

                      <button type="button" onClick={() => setEditingOrg(editingOrg?.id === o.id ? null : o)} className="text-[12px] font-semibold text-desk-text hover:underline">

                        {o.name}

                      </button>

                      <span className="text-[11px] text-desk-muted">{used} staff</span>

                      <span className="text-[11px] text-desk-muted">Catalog: <strong className="text-desk-text">{rows.toLocaleString()}</strong> rows</span>

                      <span className="font-mono text-[10px] text-desk-muted">{o.id}</span>

                    </div>

                    {vendors.length > 0 && (

                      <div className="flex flex-wrap items-center gap-1.5">

                        {vendors.map((v) => (

                          <span key={v.vendorName} className="inline-flex items-center gap-1 rounded border border-desk-border bg-desk-panel px-2 py-0.5 text-[11px] text-desk-text">

                            {v.vendorName} {fmtRows(v.rows)}

                            <button type="button" onClick={() => void removeOrgVendor(o, v.vendorName)} className="text-red-300 hover:text-red-200" title={`Remove ${v.vendorName}`}>Remove</button>

                          </span>

                        ))}

                      </div>

                    )}

                    <div className="flex flex-wrap gap-2">

                      <button type="button" onClick={() => setEditingOrg(editingOrg?.id === o.id ? null : o)} className="rounded border border-desk-border px-2 py-0.5 text-[11px] text-desk-muted hover:text-desk-text">Edit company</button>

                      <button type="button" disabled={rows === 0} onClick={() => void clearOrgCatalogs(o)} className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-200 disabled:opacity-40">Clear catalogs</button>

                      <button type="button" onClick={() => void deleteOrganization(o)} className="rounded border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-[11px] text-red-300 hover:bg-red-500/20">Delete organization</button>

                    </div>

                  </div>

                );

              })}

            </div>

          )}

        </div>

      )}




      {activeOrg && (

        <form onSubmit={saveOrg} className="panel space-y-3 border-desk-border">

          <div className="flex items-center justify-between">

            <h2 className="text-sm font-semibold text-desk-text">Company Information: {activeOrg.name}</h2>

            {isSuper && <button type="button" onClick={() => setEditingOrg(null)} className="text-xs text-desk-muted hover:text-desk-text">Close ✕</button>}

          </div>

          <div className="grid gap-3 text-xs sm:grid-cols-3">

            <label className="space-y-1"><span className="text-desk-muted">Company / FFL Name</span><input required value={activeOrg.name} onChange={(e) => setEditingOrg({ ...activeOrg, name: e.target.value })} className="field-input" /></label>

            <label className="space-y-1"><span className="text-desk-muted">FFL Number</span><input placeholder="1-63-XXX-XX-XX-XXXXX" value={activeOrg.fflNumber} onChange={(e) => setEditingOrg({ ...activeOrg, fflNumber: e.target.value })} className="field-input" /></label>

            <label className="space-y-1"><span className="text-desk-muted">Store Contact Email</span><input type="email" value={activeOrg.contactEmail} onChange={(e) => setEditingOrg({ ...activeOrg, contactEmail: e.target.value })} className="field-input" /></label>

            <label className="space-y-1"><span className="text-desk-muted">Store Phone</span><input value={activeOrg.phone} onChange={(e) => setEditingOrg({ ...activeOrg, phone: e.target.value })} className="field-input" /></label>

            <label className="space-y-1 sm:col-span-2"><span className="text-desk-muted">Premises Address</span><input value={activeOrg.address} onChange={(e) => setEditingOrg({ ...activeOrg, address: e.target.value })} className="field-input" /></label>

            {isSuper && (

              <>

                <label className="space-y-1"><span className="text-desk-muted">Subscription Plan</span><select value={activeOrg.planTier === "dealer_shop_pro" || activeOrg.planTier === "dealer_starter" ? activeOrg.planTier : "dealer_shop_pro"} onChange={(e) => setEditingOrg({ ...activeOrg, planTier: e.target.value })} className="field-input"><option value="dealer_shop_pro">Dealer Shop Pro · $59.99/mo</option><option value="dealer_starter">Dealer Starter</option></select></label>

              </>

            )}

          </div>

          <div className="flex justify-end"><button type="submit" className="rounded bg-desk-accent px-3 py-1.5 text-xs font-semibold text-white">Save Company Info</button></div>

        </form>

      )}



      <form onSubmit={create} autoComplete="off" className="panel grid gap-3 sm:grid-cols-4">

        <input required placeholder="First name" value={firstName} onChange={(e) => setFirstName(e.target.value)} className="field-input" />

        <input required placeholder="Last name" value={lastName} onChange={(e) => setLastName(e.target.value)} className="field-input" />

        <input required type="email" readOnly onFocus={(e) => e.currentTarget.removeAttribute("readOnly")} placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} className="field-input" />

        <input required type="password" readOnly onFocus={(e) => e.currentTarget.removeAttribute("readOnly")} placeholder="Temp password" value={pw} onChange={(e) => setPw(e.target.value)} className="field-input" />

        {isSuper && (

          <>

            <select value={dealerId} onChange={(e) => setDealerId(e.target.value)} className="field-input"><option value="">No Org (Public Individual)</option>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>

            {dealerId ? (

              <select value={orgRole} onChange={(e) => setOrgRole(e.target.value as U["orgRole"])} className="field-input"><option value="dealer_staff">Dealer Staff</option><option value="dealer_admin">Dealer Admin</option></select>

            ) : (

              <select value={role} onChange={(e) => setRole(e.target.value as U["role"])} className="field-input"><option value="user">Free</option><option value="pro">Individual Pro · $19.99/mo</option><option value="admin">Platform Super Admin</option></select>

            )}

          </>

        )}

        <button type="submit" className="rounded bg-desk-accent px-3 py-2 text-xs font-semibold text-white sm:col-span-2">{isSuper ? "+ Create User" : "+ Add Staff Member"}</button>

      </form>





      {sel && (

        <div className="panel space-y-3 border-desk-accent/50">

          <div className="flex items-center justify-between"><h2 className="text-sm font-semibold text-desk-text">Edit User: {sel.firstName} {sel.lastName}</h2><button type="button" onClick={() => setSel(null)} className="text-xs text-desk-muted hover:text-desk-text">Close ✕</button></div>

          <div className="grid gap-3 text-xs sm:grid-cols-3">

            <label className="space-y-1"><span className="text-desk-muted">First Name</span><input value={sel.firstName} onChange={(e) => setSel({ ...sel, firstName: e.target.value })} className="field-input" /></label>

            <label className="space-y-1"><span className="text-desk-muted">Last Name</span><input value={sel.lastName} onChange={(e) => setSel({ ...sel, lastName: e.target.value })} className="field-input" /></label>

            <label className="space-y-1"><span className="text-desk-muted">Email</span><input type="email" value={sel.email} onChange={(e) => setSel({ ...sel, email: e.target.value })} className="field-input" /></label>

            <label className="space-y-1"><span className="text-desk-muted">Phone</span><input value={sel.phone} onChange={(e) => setSel({ ...sel, phone: e.target.value })} className="field-input" /></label>

            {isSuper && (

              <>

                <label className="space-y-1"><span className="text-desk-muted">Dealer Organization</span><select value={sel.dealerId} onChange={(e) => setSel({ ...sel, dealerId: e.target.value })} className="field-input"><option value="">None (Public Individual)</option>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>

                {sel.dealerId && <label className="space-y-1"><span className="text-desk-muted">Org Role</span><select disabled={sel.isOwner} value={sel.orgRole} onChange={(e) => setSel({ ...sel, orgRole: e.target.value as U["orgRole"] })} className="field-input"><option value="dealer_staff">Dealer Staff</option><option value="dealer_admin">Dealer Admin</option></select></label>}

              </>

            )}

            <label className="space-y-1 sm:col-span-3"><span className="text-desk-muted">Notes</span><input value={sel.notes} onChange={(e) => setSel({ ...sel, notes: e.target.value })} className="field-input" /></label>

          </div>

          <div className="flex justify-end"><button type="button" onClick={() => {
            const saveDealerId = sel.dealerId && orgs.some((o) => o.id === sel.dealerId) ? sel.dealerId : "";
            void act(sel.id, { firstName: sel.firstName, lastName: sel.lastName, email: sel.email, phone: sel.phone, ...(isSuper ? { dealerId: saveDealerId, orgRole: saveDealerId ? sel.orgRole : "dealer_staff" } : {}), notes: sel.notes });
          }} className="rounded bg-desk-accent px-3 py-1.5 text-xs font-semibold text-white">Save User</button></div>

        </div>

      )}



      <div className="panel overflow-x-auto">

        <table className="w-full text-left text-xs">

          <thead><tr className="border-b border-desk-border text-desk-muted"><th className="py-2">Name</th><th>Email</th>{isSuper && <th>Dealer Org</th>}<th>Role / Plan</th>{isSuper && <th>Billing</th>}<th>Status</th><th>Actions</th></tr></thead>

          <tbody>

            {users.map((u) => (

              <tr key={u.id} onClick={() => setSel(u)} className={`cursor-pointer border-b border-desk-border/50 hover:bg-desk-bg/60 ${sel?.id === u.id ? "bg-desk-bg/80" : ""}`}>

                <td className="py-2 font-medium text-desk-accent hover:underline">{u.firstName} {u.lastName}</td>

                <td>{u.email}</td>

                {isSuper && <td className="text-desk-muted">{u.orgName || "Public Individual"}</td>}


                <td onClick={(e) => e.stopPropagation()}>

                  {u.isOwner ? <span className="rounded bg-amber-500/20 px-2 py-0.5 font-semibold text-amber-300">Super Admin (Owner)</span> : u.dealerId ? <span className="rounded border border-desk-border bg-desk-bg px-2 py-0.5 font-mono text-[11px] text-desk-text">{u.orgRole === "dealer_admin" ? "Dealer Admin" : "Dealer Staff"}</span> : isSuper ? <select value={u.role} onChange={(e) => void act(u.id, { role: e.target.value })} className="rounded border border-desk-border bg-desk-bg px-1.5 py-1"><option value="user">Free</option><option value="pro">Individual Pro · $19.99/mo</option><option value="admin">Super Admin</option></select> : <span className="text-desk-muted">{u.role === "pro" ? "Individual Pro" : "Free"}</span>}

                </td>

                {isSuper && <td className="text-[11px] text-desk-muted">{u.paypalPlan ? `${u.paypalPlan}${u.paidUntil ? ` · until ${u.paidUntil.slice(0,10)}` : ""}` : "—"}</td>}

                <td><span className={`rounded px-1.5 py-0.5 ${u.status === "active" ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/20 text-amber-300"}`}>{u.status}</span></td>

                <td onClick={(e) => e.stopPropagation()} className="space-x-1">

                  {!u.isOwner && !(!isSuper && u.orgRole === "dealer_admin") && u.status !== "active" && <button onClick={() => void act(u.id, { status: "active" })} className="rounded bg-emerald-600 px-2 py-0.5 text-white">Approve</button>}

                  {!u.isOwner && !(!isSuper && u.orgRole === "dealer_admin") && u.status === "active" && <button onClick={() => void act(u.id, { status: "disabled" })} className="rounded border border-desk-border px-2 py-0.5 text-desk-muted">Disable</button>}
                  {isSuper && !u.isOwner && <button onClick={() => { if (confirm(`Permanently delete ${u.email}?`)) void act(u.id, { action: "delete" }); }} className="rounded border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-red-300 hover:bg-red-500/20">Delete</button>}

                </td>

              </tr>

            ))}

          </tbody>

        </table>

      </div>

    </main>

  );

}

