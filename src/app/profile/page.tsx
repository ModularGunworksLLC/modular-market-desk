
"use client";

import { FormEvent, useEffect, useState } from "react";
import { PayPalSubscribe } from "@/components/billing/PayPalSubscribe";



type Prof = {

  email: string;

  firstName: string;

  lastName: string;

  phone: string;

  company: string;

  orgName?: string;

  dealerId?: string;

  orgRole?: "super_admin" | "dealer_admin" | "dealer_staff";

  role: "admin" | "pro" | "user";

  isOwner?: boolean;

};

type DealerOrg = {
  id: string;
  name: string;
  fflNumber: string;
  contactEmail: string;
  phone: string;
  address: string;
};

type DealerStaff = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  orgRole: "super_admin" | "dealer_admin" | "dealer_staff";
  status: "active" | "pending" | "disabled";
};



export default function ProfilePage() {

  const [p, setP] = useState<Prof | null>(null);

  const [role, setRole] = useState<"admin" | "pro" | "user">("user");

  const [pw, setPw] = useState("");

  const [msg, setMsg] = useState<string | null>(null);

  const [err, setErr] = useState<string | null>(null);
  const [org, setOrg] = useState<DealerOrg | null>(null);
  const [staff, setStaff] = useState<DealerStaff[]>([]);
  const [staffFirst, setStaffFirst] = useState("");
  const [staffLast, setStaffLast] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffPw, setStaffPw] = useState("");
  const [draftOrg, setDraftOrg] = useState<DealerOrg | null>(null);
  const [draftOrgId, setDraftOrgId] = useState("");
  const [dealerBusy, setDealerBusy] = useState(false);
  const [showDealerSetup, setShowDealerSetup] = useState(false);
  const [subscribedFlash, setSubscribedFlash] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const q = new URLSearchParams(window.location.search);
      if (q.get("subscribed") === "1") setSubscribedFlash(true);
      if (q.get("upgrade") === "dealer") setShowDealerSetup(true);
    }
    fetch("/api/auth/profile")
      .then(async (r) => {
        const textBody = await r.text();
        let d: Record<string, unknown> = {};
        try {
          d = textBody ? JSON.parse(textBody) : {};
        } catch {
          throw new Error(r.ok ? "Invalid profile response" : `Profile unavailable (${r.status})`);
        }
        if (!r.ok) throw new Error(typeof d.error === "string" ? d.error : `Profile unavailable (${r.status})`);
        return d as { role?: string; user?: Prof };
      })
      .then((d) => {
        setLoadErr(null);
        const nextRole = d.role === "admin" || d.role === "pro" || d.role === "user" ? d.role : "user";
        setRole(nextRole);
        if (d.user) {
          setP(d.user);
          if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("upgrade") === "dealer" && !d.user.dealerId) {
            setShowDealerSetup(true);
            setDraftOrg({
              id: "",
              name: d.user.company || "",
              fflNumber: "",
              contactEmail: d.user.email || "",
              phone: d.user.phone || "",
              address: "",
            });
          }
        }
        if (d.user?.dealerId && d.user?.orgRole === "dealer_admin") {
          Promise.all([fetch("/api/admin/orgs"), fetch("/api/admin/users")])
            .then(async ([orgRes, userRes]) => {
              const orgJson = orgRes.ok ? await orgRes.json() : { orgs: [] };
              const userJson = userRes.ok ? await userRes.json() : { users: [] };
              const firstOrg = (orgJson.orgs?.[0] as DealerOrg | undefined) ?? null;
              setOrg(firstOrg);
              setStaff(
                Array.isArray(userJson.users)
                  ? userJson.users.filter((u: { orgRole?: string }) => u.orgRole === "dealer_staff")
                  : [],
              );
            })
            .catch((e) => {
            });
        }
      })
      .catch((e) => {
        setLoadErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setLoaded(true));

  }, []);



  async function save(e: FormEvent) {

    e.preventDefault();

    if (!p) return;

    setMsg(null);

    setErr(null);

    const r = await fetch("/api/auth/profile", {

      method: "POST",

      headers: { "Content-Type": "application/json" },

      body: JSON.stringify({

        firstName: p.firstName,

        lastName: p.lastName,

        phone: p.phone,

        password: pw || undefined,

      }),

    });

    const d = await r.json();

    if (!r.ok) {

      setErr(d.error || "Save failed");

      return;

    }

    setP(d.user);

    setPw("");

    setMsg("Profile updated.");

  }



  const isDealer = Boolean(p?.dealerId);
  const isDealerAdmin = p?.orgRole === "dealer_admin";
  const storeReady = Boolean(
    org?.name?.trim() &&
    org?.fflNumber?.trim() &&
    org?.contactEmail?.trim() &&
    org?.phone?.trim() &&
    org?.address?.trim(),
  );

  async function saveStoreDetails(e: FormEvent) {
    e.preventDefault();
    if (!org) return;
    setMsg(null);
    setErr(null);
    const r = await fetch("/api/admin/orgs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update", ...org }),
    });
    const d = await r.json();
    if (!r.ok) {
      setErr(d.error || "Store save failed");
      return;
    }
    const next = (d.orgs?.[0] as DealerOrg | undefined) ?? org;
    setOrg(next);
    setMsg("Store details updated.");
  }

  async function addStaff(e: FormEvent) {
    e.preventDefault();
    if (!isDealerAdmin) return;
    setMsg(null);
    setErr(null);
    const r = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create",
        firstName: staffFirst,
        lastName: staffLast,
        email: staffEmail,
        password: staffPw,
      }),
    });
    const d = await r.json();
    if (!r.ok) {
      setErr(d.error || "Staff create failed");
      return;
    }
    setStaff(
      Array.isArray(d.users)
        ? d.users.filter((u: { orgRole?: string }) => u.orgRole === "dealer_staff")
        : [],
    );
    setStaffFirst("");
    setStaffLast("");
    setStaffEmail("");
    setStaffPw("");
    setMsg("Staff member created.");
  }

  const tierLabel = p?.isOwner

    ? "Master Admin (Owner)"

    : isDealer

      ? `Dealer Shop Pro · ${p?.orgRole === "dealer_admin" ? "Dealer Admin" : "Staff"}`

      : role === "admin"

        ? "Platform Admin"

        : role === "pro"

          ? "Individual Pro · $19.99/mo"

          : "Free";



  return (

    <main className="mx-auto max-w-2xl space-y-6 px-4 py-6">

      <div className="flex flex-wrap items-center justify-between gap-2">

        <h1 className="text-xl font-semibold text-desk-text">My Account &amp; Profile</h1>

        <span className="rounded-full border border-desk-accent/40 bg-desk-accent/15 px-3 py-1 text-xs font-semibold text-desk-text">

          {tierLabel}

        </span>

      </div>




      {subscribedFlash && (
        <div className="panel border-emerald-500/40 bg-emerald-50 text-xs text-emerald-800">
          Subscription activated. Your plan badge updates on the next page load.
        </div>
      )}

      {loadErr && (
        <div className="panel border-red-500/40 bg-red-50 text-xs text-red-700">
          {loadErr}. Refresh the page. If this keeps happening, the desk may be restarting.
        </div>
      )}

      {p && !isDealer && role === "user" && !p.isOwner && (
        <div className="panel space-y-3 text-xs">
          <div>
            <p className="text-sm font-semibold text-desk-text">Upgrade to Individual Pro · $19.99/month</p>
            <p className="mt-1 text-desk-muted">
              Fair-market value, max bid, profit, and margin for one person. Includes auction batch and the markets dashboard.
            </p>
          </div>
          <PayPalSubscribe plan="individual" />
        </div>
      )}

      {p && !isDealer && (role === "user" || role === "pro") && !p.isOwner && (
        <div className="panel space-y-3 text-xs">
          <div>
            <p className="text-sm font-semibold text-desk-text">Upgrade to Dealer Shop Pro · $59.99/month</p>
            <p className="mt-1 text-desk-muted">
              One store admin, staff seats, and shop catalog tools. Enter FFL and store details before PayPal.
            </p>
          </div>
          {!showDealerSetup && !draftOrgId && (
            <button type="button" className="rounded bg-[#9E1B1B] px-3 py-2 text-xs font-semibold text-white" onClick={() => {
              setShowDealerSetup(true);
              setDraftOrg({
                id: "",
                name: p.company || "",
                fflNumber: "",
                contactEmail: p.email || "",
                phone: p.phone || "",
                address: "",
              });
            }}>Continue to store details</button>
          )}
          {(showDealerSetup || draftOrgId) && draftOrg && !draftOrgId && (
            <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (e) => {
              e.preventDefault();
              setDealerBusy(true); setErr(null); setMsg(null);
              try {
                const r = await fetch("/api/account/dealer-setup", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    name: draftOrg.name,
                    fflNumber: draftOrg.fflNumber,
                    contactEmail: draftOrg.contactEmail,
                    phone: draftOrg.phone,
                    address: draftOrg.address,
                  }),
                });
                const d = await r.json();
                if (!r.ok) { setErr(d.error || "Store setup failed"); return; }
                setDraftOrgId(String(d.orgId || ""));
                setDraftOrg(d.org || draftOrg);
                setMsg("Store details saved. Complete PayPal to unlock Dealer.");
              } finally { setDealerBusy(false); }
            }}>
              <label className="space-y-1 sm:col-span-2"><span className="text-desk-muted">Store name</span><input required className="field-input" value={draftOrg.name} onChange={(e) => setDraftOrg({ ...draftOrg, name: e.target.value })} /></label>
              <label className="space-y-1"><span className="text-desk-muted">FFL number</span><input required className="field-input" value={draftOrg.fflNumber} onChange={(e) => setDraftOrg({ ...draftOrg, fflNumber: e.target.value })} /></label>
              <label className="space-y-1"><span className="text-desk-muted">Store phone</span><input required className="field-input" value={draftOrg.phone} onChange={(e) => setDraftOrg({ ...draftOrg, phone: e.target.value })} /></label>
              <label className="space-y-1 sm:col-span-2"><span className="text-desk-muted">Store contact email</span><input required type="email" className="field-input" value={draftOrg.contactEmail} onChange={(e) => setDraftOrg({ ...draftOrg, contactEmail: e.target.value })} /></label>
              <label className="space-y-1 sm:col-span-2"><span className="text-desk-muted">Store address</span><input required className="field-input" value={draftOrg.address} onChange={(e) => setDraftOrg({ ...draftOrg, address: e.target.value })} /></label>
              <div className="sm:col-span-2"><button disabled={dealerBusy} type="submit" className="rounded bg-[#9E1B1B] px-3 py-2 text-xs font-semibold text-white disabled:opacity-60">{dealerBusy ? "Saving…" : "Save store details & continue"}</button></div>
            </form>
          )}
          {draftOrgId && (
            <div className="space-y-2">
              <p className="text-desk-muted">Store ready ({draftOrg?.name}). Pay with PayPal to activate Dealer Shop Pro.</p>
              <PayPalSubscribe plan="dealer" orgId={draftOrgId} />
            </div>
          )}
        </div>
      )}

      {p && !isDealer && role === "user" && (
        <div className="panel border-amber-500/40 bg-amber-50 text-xs">
          <p className="font-semibold text-amber-800">Or keep Free and use fair-market value checks. See <a className="underline" href="/pricing">Plans</a>.</p>
        </div>
      )}



      {!loaded ? (
        <p className="text-xs text-desk-muted">Loading profile…</p>
      ) : p ? (
        <>
        <form onSubmit={save} autoComplete="off" className="panel space-y-4 text-xs">

          <div className="grid gap-3 sm:grid-cols-2">

            <label className="space-y-1">

              <span className="text-desk-muted">First Name</span>

              <input required value={p.firstName} onChange={(e) => setP({ ...p, firstName: e.target.value })} className="field-input" />

            </label>

            <label className="space-y-1">

              <span className="text-desk-muted">Last Name</span>

              <input required value={p.lastName} onChange={(e) => setP({ ...p, lastName: e.target.value })} className="field-input" />

            </label>

            <label className="space-y-1">

              <span className="text-desk-muted">Email (Login)</span>

              <input disabled value={p.email} className="field-input opacity-60" />

            </label>

            <label className="space-y-1">

              <span className="text-desk-muted">Phone</span>

              <input value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} className="field-input" />

            </label>



            {isDealer && (

              <div className="space-y-1 sm:col-span-2">

                <span className="text-desk-muted">Dealer Organization</span>

                <div className="flex items-center justify-between rounded border border-desk-border bg-desk-bg/60 px-3 py-2">

                  <span className="font-medium text-desk-text">{p.orgName || p.company || "Assigned Dealer"}</span>

                  {p.orgRole === "dealer_admin" && (
                    <span className="text-desk-accent">Manage Company &amp; Staff below</span>
                  )}

                </div>

              </div>

            )}



            <label className="space-y-1 sm:col-span-2">

              <span className="text-desk-muted">New Password (leave blank to keep current)</span>

              <input

                type="password"

                autoComplete="new-password"

                value={pw}

                onChange={(e) => setPw(e.target.value)}

                placeholder="6+ characters"

                className="field-input"

              />

            </label>

          </div>

          {err && <p className="text-desk-nogo">{err}</p>}

          {msg && <p className="text-emerald-700">{msg}</p>}

          <button type="submit" className="rounded bg-desk-accent px-4 py-2 font-semibold text-white">

            Save Changes

          </button>

        </form>

        {isDealerAdmin && org && (
          <form onSubmit={saveStoreDetails} autoComplete="off" className="panel space-y-4 text-xs">
            <h2 className="text-sm font-semibold text-desk-text">Store Details</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-desk-muted">Store Name</span>
                <input required value={org.name} onChange={(e) => setOrg({ ...org, name: e.target.value })} className="field-input" />
              </label>
              <label className="space-y-1">
                <span className="text-desk-muted">FFL Number</span>
                <input required value={org.fflNumber} onChange={(e) => setOrg({ ...org, fflNumber: e.target.value })} className="field-input" />
              </label>
              <label className="space-y-1">
                <span className="text-desk-muted">Store Contact Email</span>
                <input required type="email" value={org.contactEmail} onChange={(e) => setOrg({ ...org, contactEmail: e.target.value })} className="field-input" />
              </label>
              <label className="space-y-1">
                <span className="text-desk-muted">Store Phone</span>
                <input required value={org.phone} onChange={(e) => setOrg({ ...org, phone: e.target.value })} className="field-input" />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-desk-muted">Premises Address</span>
                <input required value={org.address} onChange={(e) => setOrg({ ...org, address: e.target.value })} className="field-input" />
              </label>
            </div>
            <button type="submit" className="rounded bg-desk-accent px-4 py-2 font-semibold text-white">Save Store Details</button>
          </form>
        )}

        {isDealerAdmin && (
          <form onSubmit={addStaff} autoComplete="off" className="panel space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-desk-text">Add Staff</h2>
              <span className="text-desk-muted">{staff.length} staff</span>
            </div>
            {!storeReady && (
              <p className="rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-amber-800">
                Complete store details first. Staff creation is disabled until all store fields are filled.
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-4">
              <input required placeholder="First name" value={staffFirst} onChange={(e) => setStaffFirst(e.target.value)} className="field-input" />
              <input required placeholder="Last name" value={staffLast} onChange={(e) => setStaffLast(e.target.value)} className="field-input" />
              <input required type="email" placeholder="Email" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} className="field-input sm:col-span-2" />
              <input required type="password" placeholder="Temp password" value={staffPw} onChange={(e) => setStaffPw(e.target.value)} className="field-input sm:col-span-2" />
              <button disabled={!storeReady} type="submit" className="rounded bg-desk-accent px-4 py-2 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-2">+ Add Staff Member</button>
            </div>
            {staff.length > 0 && (
              <div className="rounded border border-desk-border">
                <table className="w-full text-left text-[11px]">
                  <thead>
                    <tr className="border-b border-desk-border text-desk-muted">
                      <th className="px-2 py-1.5">Name</th>
                      <th className="px-2 py-1.5">Email</th>
                      <th className="px-2 py-1.5">Role</th>
                      <th className="px-2 py-1.5">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {staff.map((s) => (
                      <tr key={s.id} className="border-b border-desk-border/50">
                        <td className="px-2 py-1.5">{s.firstName} {s.lastName}</td>
                        <td className="px-2 py-1.5">{s.email}</td>
                        <td className="px-2 py-1.5">{s.orgRole === "dealer_admin" ? "Dealer Admin" : "Dealer Staff"}</td>
                        <td className="px-2 py-1.5">{s.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </form>
        )}
        </>

      ) : (
        <p className="text-xs text-desk-muted">{loadErr ? "Could not load profile." : "Loading profile…"}</p>
      )}

    </main>

  );

}

