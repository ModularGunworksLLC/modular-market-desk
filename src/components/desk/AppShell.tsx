"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import {
  defaultDealerDefaults,
  loadDealerDefaults,
  saveDealerDefaults,
  type DeskDealerDefaults,
} from "@/lib/desk-defaults";


const ADMIN_WS=[{id:"dash",label:"Dashboard",href:"/",tabs:[{href:"/",label:"Dashboard"}]},{id:"eval",label:"Evaluate",href:"/evaluate",tabs:[{href:"/evaluate",label:"Evaluate"}]},{id:"batch",label:"Auction Batch",href:"/batch",tabs:[{href:"/batch",label:"Auction Batch"}]},{id:"tib",label:"Trade-In Batch",href:"/trade-in/batch",tabs:[{href:"/trade-in/batch",label:"Trade-In Batch"}]},{id:"inbox",label:"Trade-In Inbox",href:"/trade-in/inbox",tabs:[{href:"/trade-in/inbox",label:"Trade-In Inbox"},{href:"/trade-in",label:"Public Form"}]},{id:"wh",label:"Data Warehouse",href:"/catalog",tabs:[{href:"/catalog",label:"Catalog & Comps"},{href:"/import",label:"Import & Sync"}]},{id:"users",label:"Users",href:"/admin/users",tabs:[{href:"/admin/users",label:"Users"}]}];const PRO_WS=[{id:"dash",label:"Dashboard",href:"/",tabs:[{href:"/",label:"Dashboard"}]},{id:"eval",label:"Evaluate",href:"/evaluate",tabs:[{href:"/evaluate",label:"Evaluate"}]},{id:"batch",label:"Auction Batch",href:"/batch",tabs:[{href:"/batch",label:"Auction Batch"}]},{id:"tib",label:"Trade-In Batch",href:"/trade-in/batch",tabs:[{href:"/trade-in/batch",label:"Trade-In Batch"}]}];const USER_WS=[{id:"eval",label:"Evaluate",href:"/evaluate",tabs:[{href:"/evaluate",label:"Evaluate"}]},{id:"tib",label:"Trade-In Batch",href:"/trade-in/batch",tabs:[{href:"/trade-in/batch",label:"Trade-In Batch"}]}];const WORKSPACES = [

  { id: "desk", label: "Desk", href: "/", tabs: [{ href: "/", label: "Markets" }, { href: "/evaluate", label: "Evaluate" }] },

  { id: "sourcing", label: "Sourcing", href: "/batch", tabs: [{ href: "/batch", label: "Auction Batch" }, { href: "/deals", label: "Wholesale" }] },

  { id: "tradeins", label: "Trade-Ins", href: "/trade-in/inbox", tabs: [{ href: "/trade-in/inbox", label: "Inbox & Closed Deals" }, { href: "/trade-in", label: "Public Form" }] },

  { id: "warehouse", label: "Data Warehouse", href: "/catalog", tabs: [{ href: "/catalog", label: "Catalog & Comps" }, { href: "/import", label: "Import & Sync" }] },

] as const;



function NavLink({ href, label, active }: { href: string; label: string; active: boolean }) {

  return <Link href={href} className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition ${active ? "bg-desk-accent/20 text-desk-text" : "text-desk-muted hover:bg-desk-panel2 hover:text-desk-text"}`}>{label}</Link>;

}




export function AppShell({ children }: { children: React.ReactNode }) {

  const pathname = usePathname();

  const isLogin = pathname === "/login";

  const isPublicTradeIn = pathname === "/trade-in";

  const [open, setOpen] = useState(false);

  const [defaults, setDefaults] = useState<DeskDealerDefaults>(defaultDealerDefaults);

  const [savedFlash,setSavedFlash]=useState(false),[role,setRole]=useState<"admin"|"pro"|"user">("admin"),[meName,setMeName]=useState(""),[pendingTi,setPendingTi]=useState(0);useEffect(()=>{fetch("/api/auth/status").then(r=>r.json()).then(d=>{if(d?.user?.name)setMeName(d.user.name);if(d?.role==="user"||d?.role==="pro")setRole(d.role);else{setRole("admin");fetch("/api/trade-in/requests").then(r=>r.json()).then(x=>{if(Array.isArray(x?.items))setPendingTi(x.items.filter((i:{status?:string})=>i.status==="submitted").length);}).catch(()=>{});}}).catch(()=>{});},[pathname]);

  useEffect(() => { setDefaults(loadDealerDefaults()); }, []);

  function persist(next: DeskDealerDefaults) {

    setDefaults(next); saveDealerDefaults(next); setSavedFlash(true);

    window.setTimeout(() => setSavedFlash(false), 1200);

    window.dispatchEvent(new CustomEvent("desk-defaults-changed", { detail: next }));

  }

  if (isLogin || isPublicTradeIn) return <>{children}</>;

  const navList=role==="user"?USER_WS:role==="pro"?PRO_WS:ADMIN_WS;const activeWs=navList.find((w) => w.tabs.some((t) => (t.href === "/" ? pathname === "/" : pathname.startsWith(t.href)))) ?? navList[0];


  return (

    <div className="min-h-screen">

      <header className="sticky top-0 z-40 border-b border-desk-border bg-desk-bg/95 backdrop-blur-sm">

        <div className="mx-auto flex max-w-[1800px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">

            <Link href="/" className="text-sm font-semibold tracking-tight text-desk-text">Gun Value Desk</Link>

            <nav className="flex flex-wrap items-center gap-1">

              {navList.map((ws)=><NavLink key={ws.id} href={ws.href} label={ws.id==="inbox"&&pendingTi>0?`${ws.label} (${pendingTi})`:ws.label} active={ws.id===activeWs?.id}/>)}

            </nav>

          </div>

          <div className="flex items-center gap-2"><Link href="/profile" className="flex items-center gap-1.5 rounded-md border border-desk-border bg-desk-panel2 px-2.5 py-1.5 text-xs text-desk-text hover:border-desk-accent"><span>{meName||"Account"}</span><span className="rounded bg-desk-bg px-1.5 py-0.5 text-[10px] font-medium uppercase text-desk-muted">{role==="admin"?"Admin":role==="pro"?"Pro":"Free"}</span>{role==="user"&&<span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-300">Upgrade</span>}</Link>{role==="admin"&&<button type="button" onClick={()=>setOpen(true)} className="rounded-md border border-desk-border bg-desk-panel2 px-3 py-1.5 text-xs font-medium text-desk-text hover:border-desk-accent">Settings</button>}<button type="button" onClick={async()=>{await fetch("/api/auth/logout",{method:"POST"});window.location.href="/login";}} className="rounded-md border border-desk-border px-2.5 py-1.5 text-xs text-desk-muted hover:text-desk-text">Sign Out</button></div>

        </div>

        <div className="border-t border-desk-border/60 bg-desk-panel/60">

          <div className="mx-auto flex max-w-[1800px] items-center gap-1 px-4 py-1.5">

            {(activeWs?.tabs??[]).map((tab) => {

              const isTabActive = tab.href === "/" ? pathname === "/" : pathname.startsWith(tab.href);

              return <Link key={tab.href} href={tab.href} className={`rounded px-2.5 py-1 text-[11px] font-medium transition ${isTabActive ? "bg-desk-panel2 text-desk-text ring-1 ring-desk-border" : "text-desk-muted hover:text-desk-text"}`}>{tab.label}</Link>;

            })}

          </div>

        </div>

      </header>

      {children}

      {open && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button
            type="button"
            className="absolute inset-0 bg-black/50"
            aria-label="Close settings"
            onClick={() => setOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-desk-border bg-desk-panel shadow-xl">
            <div className="flex items-center justify-between border-b border-desk-border px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold text-desk-text">Dealer defaults</h2>
                <p className="text-[11px] text-desk-muted">Applied to new Evaluate sessions.</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md px-2 py-1 text-xs text-desk-muted hover:text-desk-text"
              >
                Close
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              <div>
                <label className="field-label">Legacy API preference (tie-break)</label>
                <p className="mb-1 text-[11px] text-desk-muted">
                  Evaluate always shows Local + GunBroker. This only sets which channel fills older single-field APIs.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => persist({ ...defaults, sellChannel: "local" })}
                    className={`rounded-md border px-3 py-2 text-xs ${
                      defaults.sellChannel === "local"
                        ? "border-desk-accent bg-desk-accent/15 text-desk-text"
                        : "border-desk-border text-desk-muted"
                    }`}
                  >
                    Prefer Local
                  </button>
                  <button
                    type="button"
                    onClick={() => persist({ ...defaults, sellChannel: "gunbroker" })}
                    className={`rounded-md border px-3 py-2 text-xs ${
                      defaults.sellChannel === "gunbroker"
                        ? "border-desk-accent bg-desk-accent/15 text-desk-text"
                        : "border-desk-border text-desk-muted"
                    }`}
                  >
                    Prefer GunBroker
                  </button>
                </div>
              </div>

              <div>
                <label className="field-label">Min profit ($)</label>
                <input
                  className="field-input"
                  value={defaults.targetProfit}
                  onChange={(e) => setDefaults((d) => ({ ...d, targetProfit: e.target.value }))}
                  onBlur={() => persist(defaults)}
                />
              </div>

              <div>
                <label className="field-label">Min margin %</label>
                <input
                  className="field-input"
                  value={defaults.minMarginPct}
                  onChange={(e) => setDefaults((d) => ({ ...d, minMarginPct: e.target.value }))}
                  onBlur={() => persist(defaults)}
                />
              </div>

              <div>
                <label className="field-label">Local sales tax %</label>
                <input
                  className="field-input"
                  value={defaults.salesTaxPct}
                  onChange={(e) => setDefaults((d) => ({ ...d, salesTaxPct: e.target.value }))}
                  onBlur={() => persist(defaults)}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="field-label">GB outbound ship ($)</label>
                  <input
                    className="field-input"
                    value={defaults.outboundShip}
                    onChange={(e) => setDefaults((d) => ({ ...d, outboundShip: e.target.value }))}
                    onBlur={() => persist(defaults)}
                  />
                </div>
                <div>
                  <label className="field-label">GB listing fees ($)</label>
                  <input
                    className="field-input"
                    value={defaults.listingUpgrades}
                    onChange={(e) => setDefaults((d) => ({ ...d, listingUpgrades: e.target.value }))}
                    onBlur={() => persist(defaults)}
                  />
                </div>
              </div>

              <div>
                <label className="field-label">Default buyer&apos;s premium %</label>
                <input
                  className="field-input"
                  value={defaults.buyerPremiumPct}
                  onChange={(e) => setDefaults((d) => ({ ...d, buyerPremiumPct: e.target.value }))}
                  onBlur={() => persist(defaults)}
                />
              </div>

              <div>
                <label className="field-label">Purchase card % (auction)</label>
                <p className="mb-1 text-[11px] text-desk-muted">
                  Card fee on hammer + premium when you pay the auction house. Default 3%. Set 0 for cash.
                </p>
                <input
                  className="field-input"
                  value={defaults.purchaseCardPct}
                  onChange={(e) => setDefaults((d) => ({ ...d, purchaseCardPct: e.target.value }))}
                  onBlur={() => persist(defaults)}
                />
              </div>

              <div>
                <label className="field-label">Auction bid increments (fallback)</label>
                <p className="mb-2 text-[11px] text-desk-muted">
                  Used when a batch CSV has no listing next-bid. Auction URL ingest prefers HiBid{" "}
                  <span className="text-desk-text">required bid</span> from the listing.
                </p>
                <div className="space-y-2 rounded-md border border-desk-border bg-desk-panel2 p-2">
                  <div className="grid grid-cols-[1fr_1fr_auto] gap-2 text-[10px] uppercase text-desk-muted">
                    <span>Current bid under ($)</span>
                    <span>Raise by ($)</span>
                    <span />
                  </div>
                  {defaults.bidIncrements.map((band, idx) => (
                    <div key={idx} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                      <input
                        className="field-input py-1.5 text-sm"
                        inputMode="decimal"
                        value={String(band.upTo)}
                        onChange={(e) => {
                          const upTo = Number(e.target.value);
                          setDefaults((d) => {
                            const bidIncrements = d.bidIncrements.map((b, i) =>
                              i === idx ? { ...b, upTo: Number.isFinite(upTo) ? upTo : b.upTo } : b,
                            );
                            const next = { ...d, bidIncrements };
                            saveDealerDefaults(next);
                            window.dispatchEvent(new CustomEvent("desk-defaults-changed", { detail: next }));
                            return next;
                          });
                        }}
                      />
                      <input
                        className="field-input py-1.5 text-sm"
                        inputMode="decimal"
                        value={String(band.increment)}
                        onChange={(e) => {
                          const increment = Number(e.target.value);
                          setDefaults((d) => {
                            const bidIncrements = d.bidIncrements.map((b, i) =>
                              i === idx
                                ? { ...b, increment: Number.isFinite(increment) ? increment : b.increment }
                                : b,
                            );
                            const next = { ...d, bidIncrements };
                            saveDealerDefaults(next);
                            window.dispatchEvent(new CustomEvent("desk-defaults-changed", { detail: next }));
                            return next;
                          });
                        }}
                      />
                      <button
                        type="button"
                        className="rounded-md px-2 text-xs text-desk-muted hover:text-desk-nogo"
                        disabled={defaults.bidIncrements.length <= 1}
                        onClick={() => {
                          const bidIncrements = defaults.bidIncrements.filter((_, i) => i !== idx);
                          persist({ ...defaults, bidIncrements });
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="text-xs text-desk-accent hover:underline"
                    onClick={() => {
                      const last = defaults.bidIncrements[defaults.bidIncrements.length - 1];
                      persist({
                        ...defaults,
                        bidIncrements: [
                          ...defaults.bidIncrements,
                          {
                            upTo: (last?.upTo ?? 1000) * 2,
                            increment: (last?.increment ?? 25) * 2,
                          },
                        ],
                      });
                    }}
                  >
                    + Add band
                  </button>
                </div>
              </div>

              <label className="flex items-start gap-2 text-xs text-desk-text">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={defaults.buyerPaysOutboundShip}
                  onChange={(e) => persist({ ...defaults, buyerPaysOutboundShip: e.target.checked })}
                />
                <span>Buyer pays outbound shipping (default)</span>
              </label>
              <label className="flex items-start gap-2 text-xs text-desk-text">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={defaults.buyerPaysCardFee}
                  onChange={(e) => persist({ ...defaults, buyerPaysCardFee: e.target.checked })}
                />
                <span>Buyer pays card / CC fees (default)</span>
              </label>

              {savedFlash && <p className="text-xs text-desk-go">Saved.</p>}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
