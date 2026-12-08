"use client";

import Link from "next/link";
import { UpcCameraScanner } from "@/components/desk/UpcCameraScanner";
import { PhotoAiButton } from "@/components/desk/PhotoAiButton";
import { useEffect, useMemo, useState } from "react";

import { AtGlancePanel } from "@/components/desk/AtGlancePanel";
import {
  BuyerPaidFeeToggle,
  ExitComparisonPanel,
  Field,
  FieldHint,
  Stat,
} from "@/components/desk/ExitComparisonPanel";
import { OaCatalogPickers } from "@/components/desk/OaCatalogPickers";
import { SerialStolenPanel } from "@/components/desk/SerialStolenPanel";
import { TgvAdvisoryPanel } from "@/components/desk/TgvAdvisoryPanel";
import type { StolenCheckResult } from "@/lib/stolen/hotgunz";
import { allInCost } from "@/lib/arbitrage/acquisition";
import { CLIENT_DEAL_DEFAULTS } from "@/lib/arbitrage/client-defaults";
import { TRADE_IN_TARGET_PROFIT_DEFAULT, tradeInOfferFromMarketP25 } from "@/lib/trade-in/offer";
import { formatNewDealerWarning } from "@/lib/arbitrage/new-floor";
import { defaultOutboundShip } from "@/lib/arbitrage/shipping";
import { evaluateDeal } from "@/lib/arbitrage/evaluate";
import { vendorLabel } from "@/lib/tracked-vendors";
import type { DealInput, DecisionAnchor, EvaluationResult, PriceStats } from "@/lib/arbitrage/types";
import type { CompFilterMeta } from "@/lib/comp-filter";
import type { AskingCompRow, SoldCompRow } from "@/lib/gba/client";
import type { OaNearMissSuggestion, OaSelection } from "@/lib/gba/scorer";
import type { DealInsights } from "@/lib/deal-insights";
import { buildDealInsights, DEALER_OPTIONS } from "@/lib/deal-insights";
import { loadDealerDefaults, type DeskDealerDefaults } from "@/lib/desk-defaults";
import type { DeskMode, UsedSubtype, Workflow } from "@/lib/desk-mode";
import { parseMoneyField, parseMoneyFieldOrZero, usd } from "@/lib/format";
import type { TgvAdvisoryStats } from "@/lib/tgv/store";
import type { WholesaleGrid } from "@/lib/wholesale";
import type { WebCompsSummary } from "@/lib/web-comps/types";

const MODE_STORAGE_KEY = "desk-workflow";
const SUBTYPE_STORAGE_KEY = "desk-used-subtype";

interface ApiResponse {
  deskMode?: DeskMode;
  modeId?: string;
  acquisitionMode?: "auction" | "dealer";
  result: EvaluationResult;
  asking: PriceStats;
  wholesale: WholesaleGrid;
  insights?: DealInsights;
  sourceStatus: Record<string, string>;
  catalogMatch?: OaSelection | null;
  catalogSuggestions?: OaNearMissSuggestion[];
  soldListings?: SoldCompRow[];
  askingListings?: AskingCompRow[];
  compMeta?: CompFilterMeta | null;
  webComps?: WebCompsSummary | null;
  matchWarnings?: string[];
  tgvAdvisory?: TgvAdvisoryStats | null;
}

export default function DeskPage() {
  const [workflow,setWorkflow]=useState<Workflow>("used"),[userRole,setUserRole]=useState<"admin"|"pro"|"user">("admin"),[batchAdded,setBatchAdded]=useState(false);useEffect(()=>{fetch("/api/auth/status").then(r=>r.json()).then(d=>{if(!d?.ok||d?.role==="user"||d?.role==="pro"){setUserRole(!d?.ok?"user":d.role);if(!d?.ok||d.role==="user")setUsedSubtype("tradein");}else fetch("/api/vault/status").then(r=>r.json()).then(j=>setVaultOk(Boolean(j.ok))).catch(()=>setVaultOk(false));}).catch(()=>{});},[]);
  const [usedSubtype, setUsedSubtype] = useState<UsedSubtype>("auction");
  const [liveBid, setLiveBid] = useState("");
  const [form, setForm] = useState({
    manufacturer: "",
    model: "",
    upc: "",
    mpn: "",
    caliber: "",
    category: "handgun",
    sourceDealer: "",
    vendorCost: "",
    inboundShip: "",
    buyerPremiumPct: String(CLIENT_DEAL_DEFAULTS.buyerPremiumPct),
    purchaseCardPct: String(CLIENT_DEAL_DEFAULTS.purchaseCardPct),
    outboundShip: String(CLIENT_DEAL_DEFAULTS.outboundShip),
    buyerPaysOutboundShip: CLIENT_DEAL_DEFAULTS.buyerPaysOutboundShip,
    buyerPaysCardFee: CLIENT_DEAL_DEFAULTS.buyerPaysCardFee,
    listingUpgrades: String(CLIENT_DEAL_DEFAULTS.listingUpgrades),
    targetProfit: String(CLIENT_DEAL_DEFAULTS.targetProfit),
    minMarginPct: String(CLIENT_DEAL_DEFAULTS.minMarginPct),
    salesTaxPct: String(CLIENT_DEAL_DEFAULTS.salesTaxPct),
    sellChannel: "gunbroker" as "gunbroker" | "local",
    condition: "any",
    soldPrices: "",
    gbaModelId: "",
    gbaCaliberId: "",
  });
  const [data, setData] = useState<ApiResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [enriching, setEnriching] = useState(false);
  const [enrichNote, setEnrichNote] = useState<string | null>(null);
  const [vaultOk, setVaultOk] = useState<boolean | null>(null);
  const [serial, setSerial] = useState("");
  const [stolen, setStolen] = useState<StolenCheckResult | null>(null);
  const [allowStolenProceed, setAllowStolenProceed] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem(MODE_STORAGE_KEY);
    if (saved === "used" || saved === "vendor") setWorkflow(saved);
    const sub = localStorage.getItem(SUBTYPE_STORAGE_KEY);
    if (sub === "auction" || sub === "tradein") {
      setUsedSubtype(sub);
      if (sub === "tradein") setForm((f) => ({ ...f, targetProfit: String(TRADE_IN_TARGET_PROFIT_DEFAULT), buyerPremiumPct: "0", purchaseCardPct: "0" }));
    }
    const legacy = localStorage.getItem("desk-acquisition-mode");
    if (!saved && legacy === "dealer") setWorkflow("vendor");

    function applyDefaults(d: DeskDealerDefaults) {
      setForm((f) => ({
        ...f,
        targetProfit: d.targetProfit,
        minMarginPct: d.minMarginPct ?? String(CLIENT_DEAL_DEFAULTS.minMarginPct),
        salesTaxPct: d.salesTaxPct,
        outboundShip: d.outboundShip,
        listingUpgrades: d.listingUpgrades,
        buyerPremiumPct: d.buyerPremiumPct,
        purchaseCardPct: d.purchaseCardPct ?? String(CLIENT_DEAL_DEFAULTS.purchaseCardPct),
        buyerPaysOutboundShip: d.buyerPaysOutboundShip,
        buyerPaysCardFee: d.buyerPaysCardFee,
        sellChannel: d.sellChannel,
      }));
    }
    applyDefaults(loadDealerDefaults());
    const onDefaults = (e: Event) => {
      const detail = (e as CustomEvent<DeskDealerDefaults>).detail;
      if (detail) applyDefaults(detail);
    };
    window.addEventListener("desk-defaults-changed", onDefaults);
    return () => window.removeEventListener("desk-defaults-changed", onDefaults);
  }, []);

  function selectWorkflow(w: Workflow) {
    setWorkflow(w);
    localStorage.setItem(MODE_STORAGE_KEY, w);
  }

  function selectUsedSubtype(s: UsedSubtype) {
    setUsedSubtype(s);
    localStorage.setItem(SUBTYPE_STORAGE_KEY, s);
    setForm((f) => ({
      ...f,
      targetProfit: s === "tradein" ? String(TRADE_IN_TARGET_PROFIT_DEFAULT) : f.targetProfit === String(TRADE_IN_TARGET_PROFIT_DEFAULT) ? String(CLIENT_DEAL_DEFAULTS.targetProfit) : f.targetProfit,
      buyerPremiumPct: s === "tradein" ? "0" : f.buyerPremiumPct,
      purchaseCardPct: s === "tradein" ? "0" : f.purchaseCardPct,
    }));
  }

  const deskMode: DeskMode = { workflow, usedSubtype };
  const isVendor = workflow === "vendor";
  const isTradeIn = usedSubtype === "tradein";
  const isUsedAuction = workflow === "used" && usedSubtype === "auction";

  

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function lookupCatalogUpc(upc: string) {
    const clean = upc.trim();
    if (clean.length < 4) return;
    try {
      const res = await fetch(`/api/catalogs/lookup?upc=${encodeURIComponent(clean)}`);
      const j = (await res.json()) as {
        found?: boolean;
        manufacturer?: string;
        model?: string;
        caliber?: string;
        mpn?: string;
      };
      if (!j.found) { setError(`No catalog match for "${clean}" — select Make/Model below.`); return; } setError(null);
      setForm((f) => ({
        ...f,
        manufacturer: j.manufacturer || f.manufacturer,
        model: j.model || f.model,
        caliber: j.caliber || f.caliber,
        mpn: j.mpn || f.mpn, gbaModelId: "", gbaCaliberId: "" })); setTimeout(() => document.querySelector<HTMLFormElement>("form")?.requestSubmit(), 450);
    } catch {
      /* optional prefill */
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!isVendor && stolen?.status === "hit" && !allowStolenProceed) {
      setError("HotGunz HIT on this serial — clear the gun or check “I acknowledge / proceed anyway” before Evaluate.");
      return;
    }
    setLoading(true);
    setError(null);
    setData(null);
    try {
      // Used/auction: Max Bids come from sold comps — hammer is optional (check GO after).
      // Vendor: dealer price is required.
      let acquisition = 0;
      if(isVendor){const vc=parseMoneyField(form.vendorCost);if(vc!=null&&vc<0){setError("Buy / vendor price cannot be negative.");setLoading(false);return;}acquisition=vc??0;} else {
        const hammer = parseMoneyField(liveBid);
        if (hammer != null && hammer < 0) {
          setError("Hammer / live bid cannot be negative.");
          setLoading(false);
          return;
        }
        acquisition = hammer ?? 0;
      }
      const targetProfit = parseMoneyField(form.targetProfit);
      const minMarginPct = parseMoneyField(form.minMarginPct);
      const outboundShip = parseMoneyField(form.outboundShip);
      const listingUpgrades = parseMoneyField(form.listingUpgrades);
      if (targetProfit == null || minMarginPct == null || outboundShip == null || listingUpgrades == null) {
        setError("Profit, margin, outbound ship, and listing fees must be valid numbers.");
        setLoading(false);
        return;
      }

      const res = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workflow,
          usedSubtype,
          sourceDealer: form.sourceDealer || undefined,
          manufacturer: form.manufacturer,
          model: form.model,
          upc: form.upc || undefined,
          mpn: form.mpn || undefined,
          caliber: form.caliber,
          category: form.category,
          condition: isVendor ? "new" : isTradeIn ? "used" : form.condition,
          targetAcquisitionCost: acquisition,
          inboundShip: parseMoneyFieldOrZero(form.inboundShip),
          buyerPremiumPct: isVendor || isTradeIn ? 0 : parseMoneyFieldOrZero(form.buyerPremiumPct),
          purchaseCardPct: isVendor || isTradeIn ? 0 : parseMoneyFieldOrZero(form.purchaseCardPct),
          outboundShip,
          buyerPaysOutboundShip: form.buyerPaysOutboundShip,
          buyerPaysCardFee: form.buyerPaysCardFee,
          listingUpgrades,
          targetProfit,
          minMarginPct,
          sellChannel: form.sellChannel,
          salesTaxPct: parseMoneyFieldOrZero(form.salesTaxPct),
          autoComps: true,
          ...(form.gbaModelId.trim() && form.gbaCaliberId.trim()
            ? {
                gba: {
                  modelId: Number.parseInt(form.gbaModelId, 10),
                  caliberId: Number.parseInt(form.gbaCaliberId, 10),
                  condition:
                    isVendor || form.condition === "new"
                      ? ("New" as const)
                      : ("Used" as const),
                },
              }
            : {}),
          ...(form.soldPrices.trim()
            ? {
                soldPrices: form.soldPrices
                  .split(",")
                  .map((s) => parseMoneyField(s.trim()))
                  .filter((n): n is number => n != null && n > 0),
              }
            : {}),
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error?.formErrors?.join(", ") || payload.error || "Request failed");
      setData(payload as ApiResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  async function enrichWebComps(immediate = false) {
    if (!form.manufacturer.trim() || !form.model.trim()) {
      setEnrichNote("Enter manufacturer and model first.");
      return;
    }
    setEnriching(true);
    setEnrichNote(null);
    try {
      const res = await fetch("/api/web-comps/enrich", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          manufacturer: form.manufacturer,
          model: form.model,
          caliber: form.caliber || undefined,
          upc: form.upc || undefined,
          mpn: form.mpn || undefined,
          category: form.category,
          immediate,
        }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "Enrich failed");
      if (immediate) {
        setEnrichNote(
          payload.ok
            ? `Web enrich done — ${payload.inserted ?? 0} new obs, confidence ${payload.stats?.confidence ?? "n/a"}. Re-evaluate to use.`
            : payload.error || "Enrich failed",
        );
      } else {
        setEnrichNote(
          payload.queued
            ? "Queued for web enrich (drip ~15s). Re-evaluate after it finishes."
            : `Not queued: ${(payload.reason as string)?.replace(/_/g, " ") ?? "skipped"}`,
        );
      }
    } catch (err) {
      setEnrichNote(err instanceof Error ? err.message : String(err));
    } finally {
      setEnriching(false);
    }
  }

  const r = data?.result;
  const go = r?.verdict === "GO";
  const sold = r?.sold;
  const match = data?.catalogMatch;
  const soldListings = data?.soldListings ?? [];
  const askingListings = data?.askingListings ?? [];
  const title =
    match != null
      ? `${match.manufacturer} ${match.model}${match.caliber ? ` ${match.caliber}` : ""}`
      : `${form.manufacturer} ${form.model}${form.caliber ? ` ${form.caliber}` : ""}`;

  const rangePct =
    sold && sold.high > sold.low
      ? ((sold.p25 - sold.low) / (sold.high - sold.low)) * 100
      : 50;

  const isDealer = isVendor;
  const isAuction = !isVendor;
  const responseDeskMode: DeskMode = data?.deskMode ?? deskMode;

  const insights = useMemo(() => {
    if (userRole !== "admin" || !data?.result || !data.wholesale) return undefined;
    const modeId =
      data.modeId ??
      (isVendor ? "vendor" : isTradeIn ? "used-tradein" : "used-auction");
    return buildDealInsights({
      modeId: modeId as "used-auction" | "used-tradein" | "vendor",
      result: data.result,
      sold: data.result.sold,
      asking: data.asking,
      wholesale: data.wholesale,
      sourceDealer: form.sourceDealer || undefined,
    });
  }, [userRole, data, form.sourceDealer, isVendor, isTradeIn]);

  const buyerPremiumPct = isVendor || isTradeIn ? 0 : parseMoneyFieldOrZero(form.buyerPremiumPct);
  const purchaseCardPct = isVendor || isTradeIn ? 0 : parseMoneyFieldOrZero(form.purchaseCardPct);
  const inboundShipNum = parseMoneyFieldOrZero(form.inboundShip);

  const previewInput = {
    targetAcquisitionCost: isVendor
      ? parseMoneyFieldOrZero(form.vendorCost)
      : parseMoneyFieldOrZero(liveBid),
    buyerPremiumPct,
    purchaseCardPct,
    inboundShip: inboundShipNum,
  };
  const previewAllIn = allInCost(previewInput);
  const enteredHammerOrPrice = previewInput.targetAcquisitionCost;
  const wholesaleRows = insights?.wholesaleRows ?? data?.wholesale.matches ?? [];

  function buildDealInput(): DealInput {
    return {
      targetAcquisitionCost: previewInput.targetAcquisitionCost,
      inboundShip: inboundShipNum,
      buyerPremiumPct,
      purchaseCardPct,
      outboundShip: parseMoneyFieldOrZero(form.outboundShip),
      buyerPaysOutboundShip: form.buyerPaysOutboundShip,
      buyerPaysCardFee: form.buyerPaysCardFee,
      listingUpgrades: parseMoneyFieldOrZero(form.listingUpgrades),
      targetProfit: parseMoneyFieldOrZero(form.targetProfit),
      minMarginPct: parseMoneyFieldOrZero(form.minMarginPct),
      salesTaxRate: parseMoneyFieldOrZero(form.salesTaxPct) / 100,
      sellChannel: form.sellChannel,
    };
  }

  const soldForPreview = data?.result?.sold;
  const evalOpts = data
    ? {
        anchorSellPrice:
          isVendor && data.asking.count > 0 ? data.asking.low : undefined,
        decisionAnchor: (isVendor ? "low-asking" : "p25-sold") as DecisionAnchor,
        dealerFloor: data.wholesale.cheapestInStockFirearm,
        workflow: responseDeskMode.workflow,
        wholesaleCheaperExists: data.wholesale.cheaperThanTarget,
        askingCount: data.asking.count,
      }
    : undefined;

  const liveEval =
    soldForPreview && soldForPreview.count > 0 && evalOpts
      ? evaluateDeal(buildDealInput(), soldForPreview, evalOpts)
      : isVendor && data?.asking.count && evalOpts
        ? evaluateDeal(buildDealInput(), soldForPreview ?? { count: 0, low: 0, p25: 0, median: 0, p75: 0, high: 0, avg: 0 }, {
            ...evalOpts,
            anchorSellPrice: data.asking.low,
            decisionAnchor: "low-asking",
          })
        : null;
  const liveProfit = liveEval?.netProfit;
  const liveTarget = liveEval?.input.targetProfit ?? parseMoneyFieldOrZero(form.targetProfit);
  const profitGap =
    liveProfit != null && Number.isFinite(liveProfit) ? liveProfit - liveTarget : null;

  const p25Ceiling = r?.effectiveMaxHammer ?? r?.maxBid;
  const hammerOverCeiling =
    isAuction && p25Ceiling != null && enteredHammerOrPrice > p25Ceiling + 0.01;

  function renderWholesaleBlock() {
    const floor = insights?.cheapestInStock ?? data?.wholesale.cheapestInStockFirearm;
    const usedVsNew =
      !isDealer && r
        ? formatNewDealerWarning({
            allInCost: r.allInCost,
            dealerFloor: floor,
            vendorLabel: insights?.cheapestInStockDealer
              ? vendorLabel(insights.cheapestInStockDealer.vendorName)
              : null,
          })
        : null;
    return (
      <div className="panel overflow-x-auto">
        <h3 className="mb-2 text-sm font-semibold text-desk-muted">
          {isDealer ? "Wholesale — compare your dealer price" : "Wholesale — complete firearms only"}
        </h3>
        {isAuction && data?.wholesale.matchMode === "text" && (
          <p className="mb-2 text-[11px] text-desk-muted">
            Matched by brand / model / caliber (no UPC — normal for auction buys).
          </p>
        )}
        {usedVsNew ? (
          <p className="mb-3 rounded-md border border-desk-nogo/50 bg-desk-nogo/15 px-3 py-2 text-sm font-semibold text-desk-nogo">
            {usedVsNew}
          </p>
        ) : null}
        {floor != null && (
          <div className="mb-3 rounded-md border border-desk-accent/30 bg-desk-accent/10 px-3 py-2 text-sm">
            <span className="font-semibold text-desk-accent">
              {isDealer ? "Cheapest in-stock dealer: " : "New dealer floor (in stock): "}
            </span>
            <span className="num font-bold">{usd(floor)}</span>
            {isAuction && data?.wholesale.suggestedHammerCeiling != null && (
              <span className="text-desk-muted">
                {" "}
                — do not outbid new inventory; hammer ceiling ≈ {usd(data.wholesale.suggestedHammerCeiling)} dealer
              </span>
            )}
            {isDealer && r && (
              <span className="text-desk-muted"> — your all-in {usd(r.allInCost)}</span>
            )}
          </div>
        )}
        {data?.sourceStatus?.wholesaleWarning && (
          <p className="mb-2 text-sm text-desk-nogo">{data.sourceStatus.wholesaleWarning}</p>
        )}
        {wholesaleRows.length > 0 ? (
          <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="text-left text-xs uppercase text-desk-muted">
              <tr>
                <th className="py-1">Distributor</th>
                <th>Product</th>
                <th>{userRole==="admin"?"Dealer":"MAP"}</th>{userRole!=="admin"&&<th>MSRP</th>}
                {isDealer && <th>Save vs you</th>}
                <th>Stock</th>
              </tr>
            </thead>
            <tbody className="num">
              {wholesaleRows.map((m, i) => {
                const row = m as (typeof wholesaleRows)[number] & {
                  savingsVsYourCost?: number | null;
                  isYourSource?: boolean;
                };
                return (
                  <tr
                    key={i}
                    className={`border-t border-desk-border ${
                      row.isYourSource ? "bg-desk-accent/10" : ""
                    }`}
                  >
                    <td className="py-1.5 font-sans capitalize">
                      {m.vendorName}
                      {row.isYourSource && (
                        <span className="ml-1 text-[10px] font-semibold text-desk-accent">(your ad)</span>
                      )}
                    </td>
                    <td className="max-w-[280px] truncate font-sans" title={m.productLabel ?? m.model}>
                      {m.productLabel ?? m.model}
                    </td>
                    <td>{userRole==="admin"?usd(m.dealerPrice):m.mapPrice?usd(m.mapPrice):"—"}</td>{userRole!=="admin"&&<td>{m.msrp?usd(m.msrp):"—"}</td>}
                    {isDealer && (
                      <td className={row.savingsVsYourCost != null ? "text-desk-go font-semibold" : "text-desk-muted"}>
                        {row.savingsVsYourCost != null ? usd(row.savingsVsYourCost) : "—"}
                      </td>
                    )}
                    <td className="font-sans">{m.inStock ? "Yes" : "No"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        ) : (
          <p className="text-sm text-desk-muted">No distributor rows — import CSVs on /import.</p>
        )}
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-[1800px] px-4 py-6">
      {vaultOk === false && (
        <p className="mb-4 text-xs text-desk-muted">
          Live OA token needs refresh on{" "}
          <Link href="/import" className="text-desk-accent hover:underline">
            Import → Connections
          </Link>{" "}
          (only needed to re-sync catalogs). Evaluate still uses your local OA comps DB.
        </p>
      )}

      <div className="mb-4">
        <h1 className="text-lg font-semibold tracking-tight text-desk-text">Evaluate</h1>
        <p className="text-xs text-desk-muted">
          Identify → Local + GB max bids from sold comps → optional live bid to check GO.
        </p>
      </div>

      <div className="panel mb-4 space-y-2"><div className="flex items-center justify-between"><h2 className="text-sm font-semibold text-desk-muted">Workflow</h2><span className="text-[11px] text-desk-muted">{userRole==="user"?"Basic Mode":userRole==="pro"?"Pro Mode":"Staff Mode"}</span></div>{userRole==="user"?(<div className="grid grid-cols-1 gap-2 sm:grid-cols-2"><button type="button" onClick={()=>{selectWorkflow("used");selectUsedSubtype("tradein");setForm(f=>({...f,condition:"used",gbaModelId:"",gbaCaliberId:""}));setForm(f=>({...f,condition:"used",gbaModelId:"",gbaCaliberId:""}));}} className={`rounded-md border px-3 py-2 text-left text-xs transition ${!isVendor?"border-desk-accent bg-desk-accent/15 text-desk-text":"border-desk-border text-desk-muted hover:border-desk-muted"}`}><span className="block font-semibold">Used (Trade-In / FMV)</span><span className="mt-0.5 block text-[10px] opacity-80">Sold comps → Est. FMV &amp; typical dealer trade-in range</span></button><button type="button" onClick={()=>selectWorkflow("vendor")} className={`rounded-md border px-3 py-2 text-left text-xs transition ${isVendor?"border-desk-accent bg-desk-accent/15 text-desk-text":"border-desk-border text-desk-muted hover:border-desk-muted"}`}><span className="block font-semibold">New (NIB MAP Check)</span><span className="mt-0.5 block text-[10px] opacity-80">Compare asking price against public MAP / MSRP</span></button></div>):(<div className="grid grid-cols-1 gap-2 sm:grid-cols-3"><button type="button" onClick={()=>{selectWorkflow("used");selectUsedSubtype("auction");}} className={`rounded-md border px-3 py-2 text-left text-xs transition ${isUsedAuction?"border-desk-accent bg-desk-accent/15 text-desk-text":"border-desk-border text-desk-muted hover:border-desk-muted"}`}><span className="block font-semibold">Auction (Used)</span><span className="mt-0.5 block text-[10px] opacity-80">Used sold comps → max bid (buyer&apos;s premium applies)</span></button><button type="button" onClick={()=>{selectWorkflow("used");selectUsedSubtype("tradein");}} className={`rounded-md border px-3 py-2 text-left text-xs transition ${workflow==="used"&&isTradeIn?"border-desk-accent bg-desk-accent/15 text-desk-text":"border-desk-border text-desk-muted hover:border-desk-muted"}`}><span className="block font-semibold">Trade-In (Used)</span><span className="mt-0.5 block text-[10px] opacity-80">Used sold comps → cash offer (0% buyer&apos;s premium)</span></button><button type="button" onClick={()=>selectWorkflow("vendor")} className={`rounded-md border px-3 py-2 text-left text-xs transition ${isVendor?"border-desk-accent bg-desk-accent/15 text-desk-text":"border-desk-border text-desk-muted hover:border-desk-muted"}`}><span className="block font-semibold">New / NIB</span><span className="mt-0.5 block text-[10px] opacity-80">{userRole==="pro"?"Asking price vs. MAP/MSRP & NIB street":"Fixed buy price vs. wholesale/MAP & NIB street"}</span></button></div>)}</div>


      {workflow === "used" && (
        <div className="mb-4 space-y-4">
          <SerialStolenPanel
            serial={serial}
            onSerialChange={(v) => {
              setSerial(v);
              setAllowStolenProceed(false);
            }}
            stolen={stolen}
            onStolen={(r) => {
              setStolen(r);
              setAllowStolenProceed(false);
            }}
          />
          {stolen?.status === "hit" && (
            <label className="flex items-start gap-2 text-xs text-desk-nogo">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={allowStolenProceed}
                onChange={(e) => setAllowStolenProceed(e.target.checked)}
              />
              <span>I acknowledge HotGunz HIT and still want to run Evaluate (not a legal clearance).</span>
            </label>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)] 3xl:grid-cols-[400px_minmax(0,1fr)]">
        <form onSubmit={submit} className="panel space-y-4 lg:sticky lg:top-4 lg:self-start">
          <div>
            <h2 className="text-sm font-semibold text-desk-text">1. What is the gun?</h2>
            <p className="mt-0.5 text-[11px] text-desk-muted">
              Type Make / Model / Caliber. Select Make, Model, and Caliber to run pricing.
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {userRole !== "admin" && (<OaCatalogPickers externalPick={{ manufacturer: form.manufacturer, model: form.model, caliber: form.caliber }} condition={isVendor ? "new" : isTradeIn ? "used" : form.condition} onPick={(sel) => setForm((f) => ({ ...f, manufacturer: sel.manufacturer, model: sel.model, caliber: sel.caliber, gbaModelId: String(sel.modelId), gbaCaliberId: String(sel.caliberId), condition: sel.condition === "NEW" ? "new" : "used" }))} />)}
            {userRole === "admin" && (<><FieldHint
              label="Make"
              hint="Manufacturer / brand as on the gun."
              name="desk-manufacturer"
              v={form.manufacturer}
              on={(e) => {
                const manufacturer = e.target.value;
                setForm((f) => ({ ...f, manufacturer, gbaModelId: "", gbaCaliberId: "" }));
              }}
            />
            <FieldHint
              label="Model"
              hint="Model line (e.g. P320, Axis 2 XP)."
              name="desk-model"
              v={form.model}
              on={(e) => {
                const model = e.target.value;
                setForm((f) => ({ ...f, model, gbaModelId: "", gbaCaliberId: "" }));
              }}
            />
            <FieldHint
              label="Caliber"
              hint="Optional but tightens OA leaf when resolving."
              name="desk-caliber"
              v={form.caliber}
              on={(e) => {
                const caliber = e.target.value;
                setForm((f) => ({ ...f, caliber, gbaModelId: "", gbaCaliberId: "" }));
              }}
            /></>)}
            <div>
              <label className="field-label">Category</label>
              <select
                className="field-input"
                value={form.category}
                onChange={(e) => {
                  const category = e.target.value;
                  setForm((f) => ({
                    ...f,
                    category,
                    outboundShip: String(defaultOutboundShip(category)),
                  }));
                }}
              >
                <option value="handgun">Handgun</option>
                <option value="rifle">Rifle</option>
                <option value="shotgun">Shotgun</option>
              </select>
            </div>
            {!isVendor && userRole!=="user" && (
              <div>
                <label className="field-label">Condition (comps)</label>
                <select
                  className="field-input"
                  value={form.condition}
                  onChange={(e) => setForm((f) => ({ ...f, condition: e.target.value }))}
                >
                  <option value="used">Used</option><option value="new">New (NIB)</option><option value="any">Any</option>
                </select>
              </div>
            )}
          </div>

          {userRole === "admin" && (<details className="text-xs text-desk-muted">
            <summary className="cursor-pointer">OA catalog pick (for Max Bid leaf)</summary>
            <p className="mt-1 text-[11px]">
              Optional — fills Make/Model/Caliber and locks the OA model/caliber IDs used for sold comps.
            </p>
            <div className="mt-2">
              <OaCatalogPickers
                condition={isVendor ? "new" : isTradeIn ? "used" : form.condition}
                onPick={(sel) => {
                  setForm((f) => ({
                    ...f,
                    manufacturer: sel.manufacturer,
                    model: sel.model,
                    caliber: sel.caliber,
                    gbaModelId: String(sel.modelId),
                    gbaCaliberId: String(sel.caliberId),
                    condition: sel.condition === "NEW" ? "new" : "used",
                  }));
                }}
              />
            </div>
          </details>)}

          <div className="grid grid-cols-2 gap-3">
            {isVendor && (
              <div className="col-span-2 grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2 flex items-end gap-2"><div className="flex-1"><FieldHint label="UPC" hint="Strongly recommended — tightens comps to your exact SKU." name="desk-upc" v={form.upc} on={set("upc")} onBlur={() => void lookupCatalogUpc(form.upc)} /></div><button type="button" onClick={() => void lookupCatalogUpc(form.upc || form.mpn)} className="rounded-md border border-desk-border bg-desk-panel2 px-2.5 py-2 text-xs font-medium text-desk-text hover:border-desk-accent">Lookup</button><UpcCameraScanner onDetected={(c)=>{setForm((f)=>({...f,upc:c}));void lookupCatalogUpc(c);}} /><PhotoAiButton onDetected={(id)=>{const m=[id.model,id.variant].filter(Boolean).join(" ").trim();setForm((f)=>({...f,manufacturer:id.manufacturer||f.manufacturer,model:m||f.model,caliber:id.caliber||f.caliber,category:id.category&&["handgun","rifle","shotgun"].includes(id.category.toLowerCase())?id.category.toLowerCase():f.category,gbaModelId:"",gbaCaliberId:""}));}} /></div>
                {(form.manufacturer || form.model) && userRole !== "admin" && (<div className="sm:col-span-2 rounded border border-desk-go/40 bg-desk-go/10 px-2.5 py-1.5 text-xs text-desk-go">Matched: <strong>{[form.manufacturer, form.model, form.caliber].filter(Boolean).join(" · ")}</strong></div>)}
                <FieldHint
                  label="MPN / item #"
                  hint="Filters wrong variants."
                  name="desk-mpn"
                  v={form.mpn}
                  on={set("mpn")}
                />
                <div className={`col-span-2 ${userRole==="user"?"hidden":""}`}>
                  <label className="field-label">Source dealer (optional)</label>
                  <select
                    className="field-input"
                    value={form.sourceDealer}
                    onChange={(e) => setForm((f) => ({ ...f, sourceDealer: e.target.value }))}
                  >
                    <option value="">— not set —</option>
                    {DEALER_OPTIONS.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
            {!isVendor && (<div className="col-span-2 space-y-2"><div className="flex items-end gap-2"><div className="flex-1"><label className="field-label">UPC (scan box or type)</label><input className="field-input" name="desk-upc" autoComplete="off" value={form.upc} onChange={set("upc")} onBlur={() => void lookupCatalogUpc(form.upc)} placeholder="Scan or enter UPC" /></div><button type="button" onClick={() => void lookupCatalogUpc(form.upc || form.mpn)} className="rounded-md border border-desk-border bg-desk-panel2 px-2.5 py-2 text-xs font-medium text-desk-text hover:border-desk-accent">Lookup</button><UpcCameraScanner onDetected={(c)=>{setForm((f)=>({...f,upc:c}));void lookupCatalogUpc(c);}} /><PhotoAiButton onDetected={(id)=>{const m=[id.model,id.variant].filter(Boolean).join(" ").trim();setForm((f)=>({...f,manufacturer:id.manufacturer||f.manufacturer,model:m||f.model,caliber:id.caliber||f.caliber,category:id.category&&["handgun","rifle","shotgun"].includes(id.category.toLowerCase())?id.category.toLowerCase():f.category,gbaModelId:"",gbaCaliberId:""}));}} /></div><input className="field-input" name="desk-mpn" autoComplete="off" value={form.mpn} onChange={set("mpn")} placeholder="MPN / item # (optional)" /></div>)}
          </div>

          <div className={`border-t border-desk-border pt-3 space-y-3 ${userRole==="user"?"hidden":""}`}>
            <div>
              <h2 className="text-sm font-semibold text-desk-text">2. Money rules (both exits)</h2>
              <p className="mt-0.5 text-[11px] text-desk-muted">
                Every evaluate returns Local AL and GunBroker Max Bid / GO side-by-side. Set fees for both.
              </p>
            </div>
            <FieldHint
              label="Min profit ($)"
              hint="GO when that exit’s profit at P25 ≥ this amount."
              v={form.targetProfit}
              on={set("targetProfit")}
            />
            <FieldHint
              label="Min margin %"
              hint="GO also requires profit / all-in ≥ this %. Caps max bid."
              v={form.minMarginPct}
              on={set("minMarginPct")}
            />

            <FieldHint
              label="Local sales tax %"
              hint="Backed out of the local sell price (e.g. 9 for Alabama)."
              v={form.salesTaxPct}
              on={set("salesTaxPct")}
            />

            <div className="space-y-3 rounded-md border border-desk-border bg-desk-panel2/50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-desk-muted">
                GunBroker exit fees
              </p>
              <div className="grid grid-cols-2 gap-3">
                <FieldHint
                  label="Outbound ship ($)"
                  hint="Listing ship charge (buyer pays if checked below)."
                  v={form.outboundShip}
                  on={set("outboundShip")}
                />
                <FieldHint
                  label="Listing fees ($)"
                  hint="GunBroker listing upgrades — always deducted from your net."
                  v={form.listingUpgrades}
                  on={set("listingUpgrades")}
                />
              </div>
              <div className="flex flex-col gap-2">
                <BuyerPaidFeeToggle
                  id="buyer-pays-ship"
                  title="Buyer pays outbound shipping"
                  hint="Ship not deducted from GB max bid / net."
                  checked={form.buyerPaysOutboundShip}
                  onChange={(checked) => setForm((f) => ({ ...f, buyerPaysOutboundShip: checked }))}
                />
                <BuyerPaidFeeToggle
                  id="buyer-pays-card"
                  title="Buyer pays card / CC fees"
                  hint="~3% processing not deducted from GB net."
                  checked={form.buyerPaysCardFee}
                  onChange={(checked) => setForm((f) => ({ ...f, buyerPaysCardFee: checked }))}
                />
              </div>
            </div>
          </div>

          <div className="border-t border-desk-border pt-3 space-y-3">
            <div>
              <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold text-desk-text">{isVendor?(userRole==="admin"?"3. Your dealer cost":userRole==="pro"?"3. Buy / asking price":"3. Asking / retail price (optional)"):userRole==="user"?"3. Optional details":"3. Auction / buy-side (optional)"}</h2>{userRole!=="user"&&!isVendor&&(<button type="button" onClick={()=>{selectWorkflow("used");selectUsedSubtype("auction");setForm((f)=>({...f,buyerPremiumPct:"0",condition:"new"}));}} className="rounded-md border border-desk-accent/50 bg-desk-accent/10 px-2.5 py-1 text-xs font-medium text-desk-accent hover:bg-desk-accent/20">Dealer NIB Preset (0% BP, New)</button>)}</div>
              <p className="mt-0.5 text-[11px] text-desk-muted">
                {isVendor
                  ? "Price on the vendor ad."
                  : isTradeIn
                    ? "Inbound ship only — no buyer premium. Offer amount optional until after Evaluate."
                    : "Buyer’s premium + inbound set Max Bid. Hammer is optional — Evaluate first, then type the live bid to check GO."}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {isVendor && (
                <FieldHint
                  label={userRole==="admin"?"Dealer price ($)":userRole==="pro"?"Buy / asking price ($)":"Asking price ($) (optional)"}
                  hint="What you would pay on this ad."
                  v={form.vendorCost}
                  on={set("vendorCost")}
                />
              )}
              {!isVendor && (
                <div className="col-span-2">
                  <label className="field-label" htmlFor="form-live-bid">
                    {isTradeIn ? "Cash offer you’re considering ($)" : "Live bid / hammer ($)"}
                  </label>
                  <input
                    id="form-live-bid"
                    className="field-input num text-lg font-bold"
                    inputMode="decimal"
                    placeholder="Optional — leave blank to get Max Bids first"
                    value={liveBid}
                    onChange={(e) => setLiveBid(e.target.value)}
                  />
                  <p className="mt-1 text-[11px] text-desk-muted">
                    Not required to Evaluate. After results, the same field updates Local / GB GO against your
                    ceilings.
                  </p>
                </div>
              )}
              {isUsedAuction && (
                <>
                  <FieldHint
                    label="Buyer’s premium %"
                    hint="Auction house BP only (e.g. 15–18%). Purchase card is a separate field below."
                    v={form.buyerPremiumPct}
                    on={set("buyerPremiumPct")}
                  />
                  <FieldHint
                    label="Purchase card %"
                    hint="Card fee on hammer + premium when you pay the house. Default 3%. Set 0 for cash/wire."
                    v={form.purchaseCardPct}
                    on={set("purchaseCardPct")}
                  />
                </>
              )}
              <FieldHint
                label="Inbound ship ($)"
                hint="Shipping to you — leave blank for $0."
                v={form.inboundShip}
                on={set("inboundShip")}
              />
              {!isVendor && parseMoneyFieldOrZero(liveBid) > 0 && (
                <div className="col-span-2 rounded-md border border-desk-border bg-desk-panel2 px-3 py-2 text-sm">
                  <span className="text-desk-muted">Working all-in at this hammer </span>
                  <span className="num font-bold text-desk-text">{usd(previewAllIn)}</span>
                </div>
              )}
              {isVendor && (
                <div className="col-span-2 rounded-md border border-desk-border bg-desk-panel2 px-3 py-2 text-sm">
                  <span className="text-desk-muted">Working all-in </span>
                  <span className="num font-bold text-desk-text">{usd(previewAllIn)}</span>
                </div>
              )}
            </div>
          </div>

          {userRole === "admin" && (<details className="text-xs text-desk-muted">
            <summary className="cursor-pointer">Advanced (OA IDs / manual solds)</summary>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Field label="Model ID" v={form.gbaModelId} on={set("gbaModelId")} />
              <Field label="Caliber ID" v={form.gbaCaliberId} on={set("gbaCaliberId")} />
            </div>
            <input
              className="field-input mt-2"
              value={form.soldPrices}
              onChange={set("soldPrices")}
              placeholder="Manual sold prices (comma-separated)"
            />
          </details>)}

          <button
            type="submit"
            disabled={loading || !form.manufacturer.trim() || !form.model.trim()}
            className="w-full rounded-md bg-desk-accent px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {loading
              ? "Loading market comps…"
              : form.manufacturer.trim() && form.model.trim()
                ? `Get ${isTradeIn ? "max offers" : "max bids"} (Local + GunBroker)`
                : "Enter Make and Model first"}
          </button>
          {loading && (
            <p className="text-center text-xs text-desk-muted">
              Pulling sold comps from local OA cache (or live OA if needed)…
            </p>
          )}
          {form.manufacturer.trim() && form.model.trim() && !form.gbaModelId && (
            <p className="text-center text-[11px] text-desk-muted">
              No OA leaf locked — will auto-resolve for Max Bid when possible. TGV shows if OA misses.
            </p>
          )}
          {error && <p className="text-sm text-desk-nogo">{error}</p>}
        </form>

        <section className="space-y-4">
          {!data && !loading && (
            <div className="panel space-y-3 py-10 text-center text-sm text-desk-muted">
              <p className="text-base font-semibold text-desk-text">Find what a gun is worth</p>
              <ol className="mx-auto max-w-md space-y-1 text-left text-xs">
                <li>
                  1. Type <strong className="text-desk-text">Make / Model / Caliber</strong> (optional OA
                  catalog pick for Max Bid leaf)
                </li>
                <li>
                  2. Set min profit + Local tax and GunBroker fees (both exits always run)
                </li>
                <li>
                  3. Get <strong className="text-desk-text">Local + GunBroker max bids</strong> when OA
                  solds exist; TGV advisory if OA misses
                </li>
              </ol>
            </div>
          )}

          {data && (
          <>
          {match && (
            <div className="panel space-y-2 border-desk-accent/35 bg-desk-accent/5">
              <p className="text-xs font-semibold uppercase tracking-wide text-desk-accent">
                Matched OA leaf
              </p>
              <p className="text-sm text-desk-text">
                {match.manufacturer} · {match.model}
                {match.caliber ? ` · ${match.caliber}` : ""}
                <span className="ml-2 text-xs text-desk-muted">
                  ({match.conditionParam}, score {Math.round(match.score)})
                </span>
              </p>
              {(() => {
                const typedMfr = form.manufacturer.trim().toLowerCase();
                const typedModel = form.model.trim().toLowerCase();
                const typedCal = form.caliber.trim().toLowerCase();
                const corrected =
                  (typedMfr && typedMfr !== match.manufacturer.toLowerCase()) ||
                  (typedModel && typedModel !== match.model.toLowerCase()) ||
                  (typedCal && match.caliber && typedCal !== match.caliber.toLowerCase());
                return corrected ? (
                  <p className="text-xs text-desk-warn">
                    Corrected spelling for comps — free-text fields left as you typed.
                  </p>
                ) : null;
              })()}
              <button
                type="button"
                className="rounded-md border border-desk-border bg-desk-panel2 px-3 py-1.5 text-xs font-medium text-desk-text"
                onClick={() => {
                  setForm((f) => ({
                    ...f,
                    manufacturer: match.manufacturer,
                    model: match.model,
                    caliber: match.caliber || f.caliber,
                    gbaModelId: String(match.modelId),
                    gbaCaliberId: String(match.caliberId),
                    condition: match.conditionParam === "New" ? "new" : "used",
                  }));
                }}
              >
                Use OA names in form</button><button type="button" className="ml-2 rounded-md border border-desk-accent/50 bg-desk-accent/15 px-3 py-1.5 text-xs font-medium text-desk-accent" onClick={()=>{const cur=JSON.parse(localStorage.getItem("mgw_trade_in_batch")||"[]");cur.push({id:crypto.randomUUID(),manufacturer:form.manufacturer,model:form.model,caliber:form.caliber,serialNumber:serial,fmvMedian:data.result.sold.median??data.result.sold.p25??0,offerP25:(()=>{const p25=data.result.sold.p25??0;if(!(p25>0))return 0;return tradeInOfferFromMarketP25({marketP25:p25,targetProfit:TRADE_IN_TARGET_PROFIT_DEFAULT,minMarginPct:CLIENT_DEAL_DEFAULTS.minMarginPct,salesTaxRate:CLIENT_DEAL_DEFAULTS.salesTaxPct/100,outboundShip:CLIENT_DEAL_DEFAULTS.outboundShip,listingUpgrades:CLIENT_DEAL_DEFAULTS.listingUpgrades,buyerPaysOutboundShip:CLIENT_DEAL_DEFAULTS.buyerPaysOutboundShip,buyerPaysCardFee:CLIENT_DEAL_DEFAULTS.buyerPaysCardFee}).customerOffer;})()});localStorage.setItem("mgw_trade_in_batch",JSON.stringify(cur));setBatchAdded(true);setTimeout(()=>setBatchAdded(false),2000);}}>{batchAdded?"Added to Trade-In Batch ✓":"+ Add to Trade-In Batch"}</button>
            </div>
          )}

          {!match && (data.catalogSuggestions?.length ?? 0) > 0 && (
            <div className="panel space-y-2 border-desk-warn/40 bg-desk-warn/5">
              <p className="text-xs font-semibold uppercase tracking-wide text-desk-warn">
                No exact OA match — try a near miss
              </p>
              <ul className="space-y-1.5">
                {data.catalogSuggestions!.map((s) => (
                  <li key={`${s.modelId}-${s.caliberId}-${s.conditionParam}`}>
                    <button
                      type="button"
                      className="w-full rounded-md border border-desk-border bg-desk-panel2 px-3 py-2 text-left text-xs text-desk-text hover:border-desk-accent"
                      onClick={() => {
                        setForm((f) => ({
                          ...f,
                          manufacturer: s.manufacturer,
                          model: s.model,
                          caliber: s.caliber || f.caliber,
                          gbaModelId: String(s.modelId),
                          gbaCaliberId: String(s.caliberId),
                          condition: s.conditionParam === "New" ? "new" : "used",
                        }));
                      }}
                    >
                      <span className="font-semibold">
                        {s.manufacturer} · {s.model}
                        {s.caliber ? ` · ${s.caliber}` : ""}
                      </span>
                      <span className="ml-2 text-desk-muted">
                        score {Math.round(s.score)} — click to lock, then Evaluate again
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}


          {r && (isVendor || sold != null) && (() => {

            const msrp = data.wholesale.lowestMsrp ?? 0;

            const mapP = data.wholesale.lowestMapPrice ?? 0;

            const soldMed = sold && sold.count > 0 ? sold.median : 0;

            const anchor = msrp || soldMed || mapP;

            const minAsk = anchor > 0 ? anchor * 0.55 : 0;

            const rawLow = data.asking.count > 0 ? data.asking.low : 0;

            const safeLowAsk = rawLow >= minAsk && rawLow > 0 ? rawLow : soldMed >= minAsk && soldMed > 0 ? soldMed : 0;


            const askLabel = rawLow >= minAsk && rawLow > 0 ? `${data.asking.count} live asks` : soldMed > 0 ? "From NIB sold median" : "No verified NIB asks";

            const entered = parseMoneyFieldOrZero(form.vendorCost);

            const bench = safeLowAsk || msrp;

            if (userRole === "user") {

              return (

                <div className="panel space-y-3 border-desk-accent/40">

                  <div className="flex flex-wrap items-center justify-between gap-2">

                    <h3 className="text-base font-bold text-desk-text">{title}</h3>

                    <span className="rounded bg-desk-accent/15 px-2 py-0.5 text-xs font-semibold text-desk-accent">

                      {isVendor ? "NIB MSRP & Street Check" : "Used FMV & Trade-In Estimate"}

                    </span>

                  </div>


                  {!isVendor && sold && sold.count > 0 ? (

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">

                      <div className="rounded border border-desk-border bg-desk-panel2 p-3">

                        <p className="text-[11px] uppercase text-desk-muted">Est. Used FMV (Median)</p>

                        <p className="num text-xl font-bold text-desk-text">{usd(sold.median)}</p>

                        <p className="text-[11px] text-desk-muted">Range {usd(sold.p25)} – {usd(sold.p75)} ({sold.count} comps)</p>

                      </div>

                      <div className="rounded border border-desk-accent/40 bg-desk-accent/10 p-3 sm:col-span-2">

                        <p className="text-[11px] uppercase text-desk-accent">Est. Max Trade Offer</p>

                        <p className="num text-xl font-bold text-desk-text">{usd(Math.round(tradeInOfferFromMarketP25({ marketP25: sold.p25, targetProfit: TRADE_IN_TARGET_PROFIT_DEFAULT, minMarginPct: CLIENT_DEAL_DEFAULTS.minMarginPct, salesTaxRate: CLIENT_DEAL_DEFAULTS.salesTaxPct / 100, outboundShip: CLIENT_DEAL_DEFAULTS.outboundShip, listingUpgrades: CLIENT_DEAL_DEFAULTS.listingUpgrades, buyerPaysOutboundShip: CLIENT_DEAL_DEFAULTS.buyerPaysOutboundShip, buyerPaysCardFee: CLIENT_DEAL_DEFAULTS.buyerPaysCardFee }).customerOffer))}</p>

                        <p className="text-[11px] text-desk-muted">Auction-style max offer at {TRADE_IN_TARGET_PROFIT_DEFAULT} target profit, no buyer premium. Soft estimate only.</p>

                      </div>

                    </div>

                  ) : isVendor ? (

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">

                      <div className="rounded border border-desk-border bg-desk-panel2 p-3">

                        <p className="text-[11px] uppercase text-desk-muted">MSRP</p>

                        <p className="num text-xl font-bold text-desk-text">{msrp > 0 ? usd(msrp) : "—"}</p>

                        <p className="text-[11px] text-desk-muted">{mapP > 0 ? `MAP ${usd(mapP)}` : "Manufacturer list"}</p>

                      </div>

                      <div className="rounded border border-desk-border bg-desk-panel2 p-3">

                        <p className="text-[11px] uppercase text-desk-muted">Lowest NIB Ask</p>

                        <p className="num text-xl font-bold text-desk-text">{safeLowAsk > 0 ? usd(safeLowAsk) : "—"}</p>

                        <p className="text-[11px] text-desk-muted">{askLabel}</p>

                      </div>

                      <div className="rounded border border-desk-accent/40 bg-desk-accent/10 p-3">

                        <p className="text-[11px] uppercase text-desk-accent">Asking Price Check</p>

                        <p className="num text-xl font-bold text-desk-text">{entered > 0 ? usd(entered) : "Not entered"}</p>

                        {entered > 0 && bench > 0 && (

                          <p className="text-[11px] text-desk-muted">{entered <= bench ? `${usd(bench - entered)} at/below street` : `${usd(entered - bench)} above street`}</p>

                        )}

                      </div>

                    </div>

                  ) : (

                    <p className="text-sm text-desk-muted">Not enough exact used sold comps found — try picking a specific sub-model above.</p>

                  )}

                </div>

              );

            }


            if (userRole === "pro" && isVendor) {

              return (

                <div className="panel space-y-2 border-desk-accent/40">

                  <div className="flex items-center justify-between">

                    <span className="text-xs font-semibold uppercase tracking-wide text-desk-accent">NIB Street & Wholesale Benchmark</span>

                    <span className="text-[11px] text-desk-muted">{askLabel}</span>

                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">

                    <div className="rounded border border-desk-border bg-desk-panel2 p-2.5">

                      <p className="text-[10px] uppercase text-desk-muted">Lowest MAP</p>

                      <p className="num text-base font-bold text-desk-text">{mapP > 0 ? usd(mapP) : "—"}</p>

                    </div>

                    <div className="rounded border border-desk-border bg-desk-panel2 p-2.5">

                      <p className="text-[10px] uppercase text-desk-muted">MSRP</p>

                      <p className="num text-base font-bold text-desk-text">{msrp > 0 ? usd(msrp) : "—"}</p>

                    </div>

                    <div className="rounded border border-desk-border bg-desk-panel2 p-2.5">

                      <p className="text-[10px] uppercase text-desk-muted">Lowest NIB Ask</p>

                      <p className="num text-base font-bold text-desk-text">{safeLowAsk > 0 ? usd(safeLowAsk) : "—"}</p>

                    </div>

                    <div className="rounded border border-desk-border bg-desk-panel2 p-2.5">

                      <p className="text-[10px] uppercase text-desk-muted">NIB Sold Median</p>

                      <p className="num text-base font-bold text-desk-text">{soldMed > 0 ? `${usd(soldMed)} (${sold!.count})` : "—"}</p>

                    </div>

                  </div>

                </div>

              );

            }

            return null;

          })()}

          {r && (isVendor || sold != null) && userRole!=="user" && (

            <AtGlancePanel
              title={title}
              deskMode={userRole==="pro"&&isVendor&&parseMoneyFieldOrZero(form.vendorCost)<=0?{workflow:"used",usedSubtype:"tradein"}:responseDeskMode}
              result={r}
              sold={sold ?? r.sold}
              asking={data.asking}
              wholesale={data.wholesale}
              insights={insights}
              compMeta={data.compMeta}
              sourceNote={data.sourceStatus?.gba ?? null}
              webComps={data.webComps}
              liveBid={liveBid}
              onLiveBidChange={setLiveBid}
              buyerPremiumPct={buyerPremiumPct}
              purchaseCardPct={purchaseCardPct}
              inboundShip={inboundShipNum}
            />
          )}

          {data.tgvAdvisory && <TgvAdvisoryPanel tgv={data.tgvAdvisory} />}

          {data.webComps?.source === "insufficient" && (
            <div className="panel space-y-2 border-desk-warn/40 bg-desk-warn/5">
              <p className="text-sm text-desk-text">
                Insufficient verified comps for automated pricing. Enrich pulls current market listings
                (Tavily drip).
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="rounded-md border border-desk-border bg-desk-panel2 px-3 py-1.5 text-xs font-medium text-desk-text disabled:opacity-50"
                  disabled={enriching}
                  onClick={() => void enrichWebComps(false)}
                >
                  {enriching ? "Enriching…" : "Queue web enrich"}
                </button>
                <button
                  type="button"
                  className="rounded-md border border-desk-accent/40 bg-desk-accent/10 px-3 py-1.5 text-xs font-medium text-desk-accent disabled:opacity-50"
                  disabled={enriching}
                  onClick={() => void enrichWebComps(true)}
                >
                  Enrich now
                </button>
              </div>
              {enrichNote && <p className="text-xs text-desk-muted">{enrichNote}</p>}
              {data.sourceStatus?.web && (
                <p className="text-xs text-desk-muted">{data.sourceStatus.web}</p>
              )}
            </div>
          )}

          {userRole!=="user" && data.sourceStatus?.web && data.webComps?.source === "oa" && data.webComps.agreement && (
            <p className="text-xs text-desk-muted">{data.sourceStatus.web}</p>
          )}

          {userRole!=="user" && data.matchWarnings && data.matchWarnings.length > 0 && (
            <div className="panel space-y-1 border-desk-nogo/40 bg-desk-nogo/5">
              <p className="text-xs font-semibold uppercase tracking-wide text-desk-nogo">
                Match warnings
              </p>
              <ul className="space-y-1 text-xs text-desk-nogo">
                {data.matchWarnings.map((w, i) => (
                  <li key={i}>• {w}</li>
                ))}
              </ul>
            </div>
          )}

          {isVendor && insights && insights.headlines.length > 0 && (
            <div className="panel space-y-2 border-desk-accent/35 bg-desk-accent/5">
              <p className="text-xs font-medium uppercase tracking-widest text-desk-accent">
                Dealer buy — decision summary
              </p>
              <ul className="space-y-1.5 text-sm text-desk-text">
                {insights.headlines.map((line, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-desk-accent">•</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <details className={`panel group ${userRole==="user"?"hidden":""}`}>
            <summary className="cursor-pointer text-sm font-semibold text-desk-text">
              Market details
              <span className="ml-2 text-xs font-normal text-desk-muted">
                comps, exits, wholesale — expand if needed
              </span>
            </summary>
            <div className="mt-4 space-y-4 border-t border-desk-border pt-4">
              <p className="text-xs text-desk-muted">
                Fee breakdown, sold comps table, and wholesale grid. Clearing band and net @ P25 are on the Result
                card above.
              </p>

              {r && sold && sold.count > 0 && (
                <ExitComparisonPanel
                  chosen={r.chosen}
                  targetProfit={r.input.targetProfit}
                  exits={r.exits}
                  allIn={r.allInCost}
                  hammerOverCeiling={hammerOverCeiling}
                  enteredHammer={enteredHammerOrPrice}
                  isAuction={isAuction}
                  newDealerWarning={formatNewDealerWarning({
                    allInCost: r.allInCost,
                    dealerFloor: data.wholesale.cheapestInStockFirearm,
                    vendorLabel: insights?.cheapestInStockDealer
                      ? vendorLabel(insights.cheapestInStockDealer.vendorName)
                      : null,
                  })}
                />
              )}

              {soldListings.length > 0 && (
                <div className="overflow-x-auto">
                  <h3 className="mb-2 text-sm font-semibold text-desk-muted">
                    Sold comps — {soldListings.length}
                  </h3>
                  <table className="w-full min-w-[480px] text-sm">
                    <thead className="text-left text-xs uppercase text-desk-muted">
                      <tr>
                        <th className="py-1">Price</th>
                        <th>Sold</th>
                        <th>Type</th>
                      </tr>
                    </thead>
                    <tbody className="num">
                      {soldListings.slice(0, 25).map((row, i) => (
                        <tr key={i} className="border-t border-desk-border">
                          <td className="py-1.5 font-semibold">{usd(row.price)}</td>
                          <td className="font-sans text-desk-muted">{row.salesDate || "—"}</td>
                          <td className="font-sans text-desk-muted">{row.listingType || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {renderWholesaleBlock()}
            </div>
          </details>
          </>
          )}
        </section>
      </div>
    </main>
  );
}

