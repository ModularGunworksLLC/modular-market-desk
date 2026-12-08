
"use client";

import Link from "next/link";

import { useState } from "react";

import { OaCatalogPickers, type OaPickSelection } from "@/components/desk/OaCatalogPickers";
import { CLIENT_DEAL_DEFAULTS } from "@/lib/arbitrage/client-defaults";
import { TRADE_IN_TARGET_PROFIT_DEFAULT, tradeInOfferFromMarketP25 } from "@/lib/trade-in/offer";



type Preview = { title: string; badge: string; usedFmv: number; nibStreet: number; msrp: number | null; tradeLow: number; tradeHigh: number };

const DEF: Preview = { title: "Glock 19 Gen 5 MOS 9mm", badge: "Sample Comps", usedFmv: 485, nibStreet: 569, msrp: 749, tradeLow: 340, tradeHigh: 340 };



export default function WelcomePage() {

  const [pick, setPick] = useState<OaPickSelection | null>(null);

  const [upc, setUpc] = useState("");

  const [loading, setLoading] = useState(false);

  const [error, setError] = useState("");

  const [limitHit, setLimitHit] = useState(false);

  const [rem, setRem] = useState<number | null>(null);

  const [pv, setPv] = useState<Preview>(DEF);


  async function onCheck(e: React.FormEvent) {

    e.preventDefault();

    const u = upc.trim().replace(/[-\s]/g, "");

    if (!pick && !u) { setError("Select Make, Model, and Caliber, or enter a UPC/SKU."); return; }

    if (loading) return;

    setLoading(true); setError(""); setLimitHit(false);

    try {

      const body = pick ? { workflow: "used", usedSubtype: "tradein", manufacturer: pick.manufacturer, model: pick.model, caliber: pick.caliber, condition: "used", targetAcquisitionCost: 0, autoComps: true, gba: { modelId: pick.modelId, caliberId: pick.caliberId, condition: "Used" } } : { workflow: "used", usedSubtype: "tradein", manufacturer: "Lookup", model: u, caliber: "", upc: /^\d{8,14}$/.test(u) ? u : undefined, mpn: /^\d{8,14}$/.test(u) ? undefined : u, condition: "used", targetAcquisitionCost: 0, autoComps: true };


      const r = await fetch("/api/evaluate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

      const ev = await r.json().catch(() => ({}));

      if (r.status === 429 || ev.code === "GUEST_LIMIT_REACHED") { setLimitHit(true); setRem(0); setError(ev.error || "Free limit reached."); return; }

      if (!r.ok) { setError(ev.error?.formErrors?.join(", ") || ev.error || "Lookup failed"); return; }

      const fmv = Math.round(ev.result?.sold?.median || ev.result?.sold?.p25 || 0);

      const m0 = (ev.wholesale?.firearmMatches || [])[0];

      const msrp = m0?.msrp ? Math.round(m0.msrp) : null;

      const nib = Math.round(ev.asking?.low || ev.asking?.median || m0?.mapPrice || msrp || 0);

      const title = pick ? `${pick.manufacturer} ${pick.model} - ${pick.caliber}` : [ev.catalogMatch?.manufacturerName, ev.catalogMatch?.modelName, ev.catalogMatch?.caliberName].filter(Boolean).join(" ") || u;

      const p25 = Math.round(ev.result?.sold?.p25 || fmv);
      const tradeOffer = tradeInOfferFromMarketP25({
        marketP25: p25,
        targetProfit: TRADE_IN_TARGET_PROFIT_DEFAULT,
        minMarginPct: CLIENT_DEAL_DEFAULTS.minMarginPct,
        salesTaxRate: CLIENT_DEAL_DEFAULTS.salesTaxPct / 100,
        outboundShip: CLIENT_DEAL_DEFAULTS.outboundShip,
        listingUpgrades: CLIENT_DEAL_DEFAULTS.listingUpgrades,
        buyerPaysOutboundShip: CLIENT_DEAL_DEFAULTS.buyerPaysOutboundShip,
        buyerPaysCardFee: CLIENT_DEAL_DEFAULTS.buyerPaysCardFee,
      }).customerOffer;
      setPv({ title, badge: "Live Comps", usedFmv: fmv, nibStreet: nib, msrp, tradeLow: Math.round(tradeOffer), tradeHigh: Math.round(tradeOffer) });

      if (typeof ev.guestRemaining === "number") setRem(ev.guestRemaining);

    } catch { setError("Unable to run valuation."); } finally { setLoading(false); }

  }


  return (

    <main className="min-h-screen bg-[#F6F7F9] text-slate-900">

      <section className="mx-auto max-w-[1400px] px-4 pt-8 pb-6">

        <div className="rounded-xl bg-[#141B24] px-6 py-12 text-center shadow-lg sm:px-12">

          <h1 className="text-2xl font-extrabold uppercase tracking-wide text-white sm:text-4xl">Real Firearm Valuations &bull; Street Checks &bull; FFL Trade-Ins</h1>

          <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">Stop guessing on GunBroker asking prices. Get verified Used FMV, scrubbed NIB Street Checks, and margin-protected trade-in ranges backed by live market data.</p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">

            <Link href="/evaluate" className="rounded-md bg-[#9E1B1B] px-6 py-3 text-sm font-bold text-white shadow hover:bg-[#b52222]">Valuation Desk</Link>

            <Link href="/login" className="rounded-md bg-white px-6 py-3 text-sm font-bold text-slate-900 shadow hover:bg-slate-100">FFL Dealer Sign In</Link>

            <Link href="/markets" className="rounded-md bg-white px-6 py-3 text-sm font-bold text-slate-900 shadow hover:bg-slate-100">Market Trends</Link>

            <Link href="/trade-in" className="rounded-md bg-white px-6 py-3 text-sm font-bold text-slate-900 shadow hover:bg-slate-100">Submit a Trade-In</Link>

          </div>

        </div>

      </section>


      <section className="mx-auto max-w-[1400px] px-4 pb-14">

        <div className="grid gap-6 lg:grid-cols-12">

          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">

            <div className="flex items-center justify-between"><span className="text-xs font-bold uppercase tracking-wider text-[#9E1B1B]">Live Valuation Preview</span><span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{rem !== null ? `${pv.badge} (${rem}/3 left)` : pv.badge}</span></div>

            <h2 className="mt-1 text-xl font-extrabold text-slate-900">{pv.title}</h2>

            <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><div className="text-[11px] font-medium text-slate-500">Used FMV</div><div className="mt-1 font-mono text-xl font-extrabold text-slate-900">{pv.usedFmv > 0 ? `$${pv.usedFmv.toLocaleString()}` : "N/A"}</div></div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><div className="text-[11px] font-medium text-slate-500">NIB Street</div><div className="mt-1 font-mono text-xl font-extrabold text-slate-900">{pv.nibStreet > 0 ? `$${pv.nibStreet.toLocaleString()}` : "N/A"}</div>{pv.msrp && <div className="text-[10px] text-slate-400">MSRP ${pv.msrp.toLocaleString()}</div>}</div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><div className="text-[11px] font-medium text-slate-500">Trade-In Range</div><div className="mt-1 font-mono text-base font-extrabold text-[#9E1B1B]">{pv.tradeLow > 0 ? `$${pv.tradeLow.toLocaleString()}-$${pv.tradeHigh.toLocaleString()}` : "N/A"}</div></div>

            </div>


            <form onSubmit={onCheck} className="mt-4 space-y-3">

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-900 [&>div]:!bg-transparent [&>div]:!border-0 [&>div]:!p-0 [&_input]:!bg-white [&_input]:!text-slate-900 [&_input]:!border-slate-300 [&_select]:!bg-white [&_select]:!text-slate-900 [&_select]:!border-slate-300 [&_label]:!text-slate-700 [&_span]:!text-slate-600 [&_ul]:!bg-white [&_ul]:!border-slate-300 [&_ul_button]:!text-slate-900 [&_ul_button:hover]:!bg-slate-100 [&_ul_span:first-child]:!text-slate-900 [&_ul_span:last-child]:!text-slate-500"><OaCatalogPickers condition="used" onPick={(s) => { setPick(s); setUpc(""); }} /></div>


              <div>

                <div className="mb-1 flex items-center justify-between"><label className="text-[11px] font-bold text-slate-600">Or Enter UPC / SKU</label>{rem !== null && <span className="text-[11px] font-semibold text-slate-500">{rem} of 3 free checks left</span>}</div>

                <div className="flex gap-2">

                  <input value={upc} onChange={(e) => { setUpc(e.target.value); if (e.target.value.trim()) setPick(null); }} placeholder="12-digit UPC or MPN..." className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[#9E1B1B]" />

                  <button type="submit" disabled={loading} className="rounded-md bg-[#162235] px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60">{loading ? "Checking..." : "Check"}</button>

                </div>

              </div>

              {error && <p className="text-xs font-medium text-[#9E1B1B]">{error}</p>}

              {limitHit && <Link href="/login" className="inline-block rounded-md bg-[#9E1B1B] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#b52222]">Create Free Tier 1 Account &rarr;</Link>}

            </form>

          </div>


          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-red-100 text-sm font-bold text-[#9E1B1B]">FMV</div><h3 className="text-base font-bold text-slate-900">Used FMV Engine</h3><p className="mt-1 text-xs leading-relaxed text-slate-600">Sold median valuations with parts, optics, cases, and empty boxes scrubbed out automatically.</p></div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-sm font-bold text-[#162235]">NIB</div><h3 className="text-base font-bold text-slate-900">NIB Street Check</h3><p className="mt-1 text-xs leading-relaxed text-slate-600">Compare real-time retail floor pricing against MSRP and MAP so you never overpay.</p></div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 text-sm font-bold text-emerald-800">FFL</div><h3 className="text-base font-bold text-slate-900">Private Distributor Sync</h3><p className="mt-1 text-xs leading-relaxed text-slate-600">Isolated Lipsey&apos;s and distributor CSV catalogs scoped strictly to your FFL organization.</p></div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-sm font-bold text-amber-800">TI</div><h3 className="text-base font-bold text-slate-900">Trade-In &amp; Auction Batch</h3><p className="mt-1 text-xs leading-relaxed text-slate-600">Calculate max auction bids in bulk and manage customer trade-in offers in one inbox.</p></div>

          </div>

        </div>

      </section>

    </main>

  );

}
