
"use client";

import Link from "next/link";

import { usePathname } from "next/navigation";

import { useEffect, useState } from "react";

import { defaultDealerDefaults, loadDealerDefaults, saveDealerDefaults, type DeskDealerDefaults } from "@/lib/desk-defaults";



const ADMIN_WS = [{ id: "dash", label: "Dashboard", href: "/markets" }, { id: "eval", label: "Valuation Desk", href: "/evaluate" }, { id: "batch", label: "Auction Batch", href: "/batch" }, { id: "tib", label: "Trade-In Batch", href: "/trade-in/batch" }, { id: "inbox", label: "Trade-In Inbox", href: "/trade-in/inbox" }, { id: "wh", label: "Catalog & Sync", href: "/catalog" }, { id: "users", label: "Users", href: "/admin/users" }];

const PRO_WS = [{ id: "dash", label: "Dashboard", href: "/markets" }, { id: "eval", label: "Valuation Desk", href: "/evaluate" }, { id: "batch", label: "Auction Batch", href: "/batch" }, { id: "tib", label: "Trade-In Batch", href: "/trade-in/batch" }];

const DEALER_ADMIN_WS = [...PRO_WS, { id: "wh", label: "Catalog", href: "/catalog" }, { id: "users", label: "Staff", href: "/admin/users" }];

const DEALER_STAFF_WS = [...PRO_WS, { id: "wh", label: "Catalog", href: "/catalog" }];

const USER_WS = [{ id: "home", label: "Home", href: "/" }, { id: "eval", label: "Valuation Desk", href: "/evaluate" }, { id: "tib", label: "Trade-In Batch", href: "/trade-in/batch" }, { id: "ti", label: "Sell Us Your Firearm", href: "/trade-in" }];



export function AppShell({ children }: { children: React.ReactNode }) {

  const pathname = usePathname();

  const [open, setOpen] = useState(false);

  const [defaults, setDefaults] = useState<DeskDealerDefaults>(defaultDealerDefaults);

  const [savedFlash, setSavedFlash] = useState(false);

  const [role, setRole] = useState<"admin" | "pro" | "user">("user");

  const [dealerId, setDealerId] = useState("");

  const [orgRole, setOrgRole] = useState<"" | "super_admin" | "dealer_admin" | "dealer_staff">("");

  const [meName, setMeName] = useState("");

  const [pendingTi, setPendingTi] = useState(0);

  const [authReady, setAuthReady] = useState(false);



  useEffect(() => {

    let cancelled = false;
    fetch("/api/auth/status").then((r) => r.json()).then((d) => {
      if (cancelled) return;

      if (d?.user?.name) setMeName(d.user.name); else setMeName("");

      setDealerId(typeof d?.user?.dealerId === "string" ? d.user.dealerId : "");
      const nextOrg = d?.user?.orgRole;
      setOrgRole(nextOrg === "super_admin" || nextOrg === "dealer_admin" || nextOrg === "dealer_staff" ? nextOrg : "");

      if (d?.role === "admin" || d?.role === "pro" || d?.role === "user") setRole(d.role);

      if (d?.role === "admin") fetch("/api/trade-in/requests").then((r) => r.json()).then((x) => { if (Array.isArray(x?.items)) setPendingTi(x.items.filter((i: { status?: string }) => i.status === "submitted").length); }).catch(() => {});

    }).catch(() => {}).finally(() => { if (!cancelled) setAuthReady(true); });

    return () => { cancelled = true; };

  }, [pathname]);



  useEffect(() => { setDefaults(loadDealerDefaults()); }, []);

  function persist(next: DeskDealerDefaults) {

    setDefaults(next); saveDealerDefaults(next); setSavedFlash(true);

    window.setTimeout(() => setSavedFlash(false), 1200);

    window.dispatchEvent(new CustomEvent("desk-defaults-changed", { detail: next }));

  }



  const wsList =
    role === "admin"
      ? ADMIN_WS
      : orgRole === "dealer_admin"
        ? DEALER_ADMIN_WS
        : dealerId
          ? DEALER_STAFF_WS
          : role === "pro"
            ? PRO_WS
            : USER_WS;



  const isStorefront = authReady && !meName;
  return (

    <div className="min-h-screen bg-[#F6F7F9] text-slate-900 mgw-public-theme">

      <header className="sticky top-0 z-40 shadow-md">

        <div className="pt-5 text-white" style={{ background: "linear-gradient(135deg, rgba(24,26,27,0.15) 0%, rgba(24,26,27,0.05) 100%), url('/Header-flagV2.png') center top/cover no-repeat" }}>

          <div className="relative mx-auto flex max-w-[1400px] items-center justify-center px-6 py-4">

            <Link href="/" className="left-6 flex flex-col items-center gap-1 transition hover:scale-105 sm:absolute">

              <img src="/modular-gunworks-llc.png" alt="Modular Gunworks Logo" className="h-[68px] w-auto rounded-lg bg-white/95 p-1.5 shadow-md" />

              <span className="text-[11px] font-bold tracking-widest text-white drop-shadow">HOME</span>

            </Link>

            <p className="text-center text-2xl font-black uppercase tracking-[2px] text-white sm:text-[2rem]" style={{ textShadow: "0 0 1px rgba(0,0,0,0.9), 0 1px 2px rgba(0,0,0,0.85), 0 2px 14px rgba(0,0,0,0.55)" }}>MODULAR GUNWORKS LLC</p>

            <div className="right-6 flex items-center gap-2 sm:absolute">

              {!authReady ? (
                <span className="rounded border border-white/20 bg-black/30 px-3 py-1.5 text-xs font-bold text-white/70">…</span>
              ) : isStorefront ? (

                <>

                  <Link href="/pricing" className="rounded border border-white/40 bg-black/45 px-3 py-1.5 text-xs font-bold text-white hover:bg-black/65">Plans</Link>

                  <a href="https://modulargunworks.com" target="_blank" rel="noopener noreferrer" className="rounded border border-white/40 bg-black/45 px-3 py-1.5 text-xs font-bold text-white hover:bg-black/65">Shop Store</a>

                  <Link href="/login" className="rounded bg-[#9E1B1B] px-3.5 py-1.5 text-xs font-bold text-white shadow hover:bg-[#b52222]">Sign In / Join</Link>

                </>

              ) : (

                <>

                  <Link href="/pricing" className="rounded border border-white/30 bg-black/55 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-black/75">Plans</Link>

                  <Link href="/profile" className="flex items-center gap-1.5 rounded border border-white/30 bg-black/55 px-3 py-1.5 text-xs font-bold text-white hover:bg-black/75">

                    <span>{meName}</span>

                    <span className="rounded bg-[#9E1B1B] px-1.5 py-0.5 text-[10px] uppercase">{role === "admin" ? "Admin" : dealerId ? "Dealer Shop Pro" : role === "pro" ? "Individual Pro" : "Free"}</span>

                  </Link>

                  {role === "admin" && <button type="button" onClick={() => setOpen(true)} className="rounded border border-white/30 bg-black/55 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-black/75">Settings</button>}

                  <button type="button" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); window.location.href = "/"; }} className="rounded border border-white/30 bg-black/55 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-black/75">Sign Out</button>

                </>

              )}

            </div>

          </div>

          <div className="px-4 pb-3 pt-1 text-center">

            <p className="text-sm font-semibold text-white/95 drop-shadow">{dealerId ? "Dealer Shop Pro · Valuation · Catalog · Auction tools" : "Licensed FFL · Gun Value Desk & Trade-In Valuations · Huntsville, Alabama"}</p>

            {!dealerId && (
            <div className="mt-1 flex flex-wrap justify-center gap-5 text-sm font-semibold text-white drop-shadow">

              <a href="https://www.modulargunworks.com/ffl-transfers/" target="_blank" rel="noopener noreferrer" className="hover:text-yellow-300">FFL transfers</a>

              <a href="https://modulargunworks.com" target="_blank" rel="noopener noreferrer" className="hover:text-yellow-300">Services</a>

              <a href="https://modulargunworks.com" target="_blank" rel="noopener noreferrer" className="hover:text-yellow-300">Contact & hours</a>

            </div>
            )}

          </div>

        </div>

        <nav className="bg-[#181a1b] text-white">

          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-center gap-6 px-4 py-2.5 text-xs font-bold tracking-wide">

            {!authReady ? null : isStorefront ? (

              <>

                <Link href="/" className={pathname === "/" ? "text-yellow-300" : "hover:text-yellow-300"}>Home</Link>

                <Link href="/evaluate" className={pathname.startsWith("/evaluate") ? "text-yellow-300" : "hover:text-yellow-300"}>Valuation Desk</Link>

                <Link href="/pricing" className={pathname.startsWith("/pricing") ? "text-yellow-300" : "hover:text-yellow-300"}>Plans</Link>

                <Link href="/trade-in" className={pathname.startsWith("/trade-in") ? "text-yellow-300" : "hover:text-yellow-300"}>Sell Us Your Firearm</Link>

              </>

            ) : (

              wsList.map((ws) => (

                <Link key={ws.id} href={ws.href} className={(ws.href === "/" ? pathname === "/" : pathname.startsWith(ws.href)) ? "text-yellow-300" : "hover:text-yellow-300"}>

                  {ws.id === "inbox" && pendingTi > 0 ? `${ws.label} (${pendingTi})` : ws.label}

                </Link>

              ))

            )}

            {!dealerId && (
              <>
            <a href="https://modulargunworks.com" target="_blank" rel="noopener noreferrer" className="hover:text-yellow-300">Online Catalog</a>

            <a href="https://www.modulargunworks.com/ffl-transfers/" target="_blank" rel="noopener noreferrer" className="hover:text-yellow-300">FFL Transfers</a>
              </>
            )}

          </div>

        </nav>

        <div className="bg-[#9E1B1B] px-4 py-1.5 text-center text-xs font-bold tracking-wide text-white">★ Veteran Owned &bull; Huntsville, AL &bull; Professional Service</div>

      </header>

      {children}

      {open && (

        <div className="fixed inset-0 z-50 flex justify-end">

          <button type="button" className="absolute inset-0 bg-black/50" aria-label="Close settings" onClick={() => setOpen(false)} />

          <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white p-4 text-slate-900 shadow-xl">

            <div className="flex items-center justify-between border-b border-slate-200 pb-3">

              <div><h2 className="text-sm font-bold">Dealer Defaults</h2><p className="text-xs text-slate-500">Applied to new Evaluate sessions.</p></div>

              <button type="button" onClick={() => setOpen(false)} className="rounded px-2 py-1 text-xs text-slate-500 hover:text-slate-900">Close</button>

            </div>

            <div className="mt-4 space-y-3 text-xs">

              <label className="block">Buyer Premium (%)<input type="number" step="0.5" value={defaults.buyerPremiumPct} onChange={(e) => persist({ ...defaults, buyerPremiumPct: e.target.value })} className="field-input mt-1" /></label>

              <label className="block">Inbound Shipping ($)<input type="number" step="1" value={defaults.outboundShip} onChange={(e) => persist({ ...defaults, outboundShip: e.target.value })} className="field-input mt-1" /></label>

              <label className="block">Target Net Profit ($)<input type="number" step="5" value={defaults.targetProfit} onChange={(e) => persist({ ...defaults, targetProfit: e.target.value })} className="field-input mt-1" /></label>

              {savedFlash && <p className="font-semibold text-emerald-600">Saved.</p>}

            </div>

          </aside>

        </div>

      )}

    </div>

  );

}

