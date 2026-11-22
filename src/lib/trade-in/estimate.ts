
import { DEAL_DEFAULTS } from "@/lib/arbitrage/constants";

import { round2 } from "@/lib/arbitrage/fees";

import { maxBid } from "@/lib/arbitrage/maxBid";

import { routeGunBroker, routeLocalAlabama } from "@/lib/arbitrage/routes";

import { summarize } from "@/lib/arbitrage/stats";

import { filterOutlierPrices } from "@/lib/comp-filter";

import { querySupplementarySoldComps } from "@/lib/historical-warehouse";

import { loadLocalMarket } from "@/lib/oa/local-comps";

import { loadDepsAndResolve } from "@/lib/oa/resolve-local";



export const TRADE_IN_MIN_SOLD_COUNT = 5;



export function tradeInTargetProfit(): number {

  const raw = process.env.TRADE_IN_TARGET_PROFIT;

  if (raw == null || raw.trim() === "") return 100;

  const v = Number(raw);

  return Number.isFinite(v) && v >= 0 ? v : 100;

}




export type TradeInOfferBreakdown = {

  marketP25: number;

  localNet: number;

  gbNet: number;

  localMaxOffer: number;

  gbMaxOffer: number;

  customerOffer: number;

  targetProfit: number;

  minMarginPct: number;

};



export function tradeInOfferFromMarketP25(params: {

  marketP25: number;

  targetProfit: number;

  minMarginPct: number;

  salesTaxRate: number;

  outboundShip: number;

  listingUpgrades: number;

  buyerPaysOutboundShip?: boolean;

  buyerPaysCardFee?: boolean;

}): TradeInOfferBreakdown {

  const G = Math.max(0, params.marketP25);

  const local = routeLocalAlabama({ sellPrice: G, salesTaxRate: params.salesTaxRate });

  const gb = routeGunBroker({

    sellPrice: G,

    outboundShip: params.outboundShip,

    listingUpgrades: params.listingUpgrades,

    buyerPaysOutboundShip: params.buyerPaysOutboundShip,

    buyerPaysCardFee: params.buyerPaysCardFee,

  });

  const bidParams = { targetProfit: params.targetProfit, minMarginPct: params.minMarginPct, inboundShip: 0, buyerPremiumPct: 0 };

  const localMaxOffer = maxBid({ bestNet: local.net, ...bidParams });

  const gbMaxOffer = maxBid({ bestNet: gb.net, ...bidParams });

  return {

    marketP25: round2(G),

    localNet: local.net,

    gbNet: gb.net,

    localMaxOffer,

    gbMaxOffer,

    customerOffer: round2(Math.min(localMaxOffer, gbMaxOffer)),

    targetProfit: params.targetProfit,

    minMarginPct: params.minMarginPct,

  };

}




export type TradeInEstimateResult = {

  ok: boolean;

  estimateP25: number | null;

  fmvLow: number | null;

  fmvMedian: number | null;

  fmvHigh: number | null;

  fmvLabel: string;

  soldCount: number;

  compSources: string[];

  label: string;

  staffLabel: string;

  matchedManufacturer: string | null;

  matchedModel: string | null;

  matchedCaliber: string | null;

  oaModelId: number | null;

  oaCaliberId: number | null;

  message: string;

};



function emptyResult(partial: Partial<TradeInEstimateResult> & { message: string }): TradeInEstimateResult {

  return {

    ok: false, estimateP25: null, fmvLow: null, fmvMedian: null, fmvHigh: null, fmvLabel: "",

    soldCount: 0, compSources: [], label: "", staffLabel: "",

    matchedManufacturer: null, matchedModel: null, matchedCaliber: null, oaModelId: null, oaCaliberId: null,

    ...partial,

  };

}




export async function estimateTradeInInterest(args: {

  manufacturer: string;

  model: string;

  caliber?: string;

}): Promise<TradeInEstimateResult> {

  const manufacturer = args.manufacturer.trim();

  const model = args.model.trim();

  if (!manufacturer || !model) return emptyResult({ message: "Enter make and model." });



  const selection = await loadDepsAndResolve({

    manufacturer, model, caliber: args.caliber?.trim() || undefined, condition: "used",

  });

  const local = selection

    ? await loadLocalMarket({

        modelId: selection.modelId, caliberId: selection.caliberId, condition: "Used",

        manufacturer: selection.manufacturer, model: selection.model, caliber: selection.caliber,

      })

    : null;




  const oaPrices = local && local.sold.count > 0 ? local.soldRows.map((r) => r.price) : [];

  const compSources: string[] = oaPrices.length > 0 ? ["outdoor_analytics"] : [];

  let blendedStats = local && local.sold.count > 0 ? local.sold : summarize([]);



  if (blendedStats.count < TRADE_IN_MIN_SOLD_COUNT) {

    const supp = await querySupplementarySoldComps({

      manufacturer: selection?.manufacturer ?? manufacturer,

      model: selection?.model ?? model,

      caliber: selection?.caliber ?? (args.caliber?.trim() || undefined),

      condition: "used",

    });

    if (supp.length > 0) {

      for (const r of supp) if (!compSources.includes(r.source)) compSources.push(r.source);

      blendedStats = summarize(filterOutlierPrices([...oaPrices, ...supp.map((r) => r.price)]).filtered);

    }

  }




  const matched = {

    matchedManufacturer: selection?.manufacturer ?? manufacturer,

    matchedModel: selection?.model ?? model,

    matchedCaliber: selection?.caliber ?? (args.caliber?.trim() || null),

    oaModelId: selection?.modelId ?? null,

    oaCaliberId: selection?.caliberId ?? null,

    soldCount: blendedStats.count,

    compSources,

  };

  if (blendedStats.count === 0 || !(blendedStats.p25 > 0)) {

    return emptyResult({ ...matched, message: "No used sold comps yet — submit with photos for manual review." });

  }

  if (blendedStats.count < TRADE_IN_MIN_SOLD_COUNT) {

    return emptyResult({

      ...matched,

      message: `Only ${blendedStats.count} used sold comps — submit with photos for manual review (need ${TRADE_IN_MIN_SOLD_COUNT}+ for an estimate).`,

    });

  }

  const targetProfit = tradeInTargetProfit();

  const offer = tradeInOfferFromMarketP25({

    marketP25: blendedStats.p25, targetProfit, minMarginPct: DEAL_DEFAULTS.minMarginPct,

    salesTaxRate: DEAL_DEFAULTS.salesTaxPct / 100, outboundShip: DEAL_DEFAULTS.outboundShip,

    listingUpgrades: DEAL_DEFAULTS.listingUpgrades, buyerPaysOutboundShip: DEAL_DEFAULTS.buyerPaysOutboundShip,

    buyerPaysCardFee: DEAL_DEFAULTS.buyerPaysCardFee,

  });

  const fmvLow = round2(blendedStats.p25);

  const fmvMedian = round2(blendedStats.median);

  const fmvHigh = round2(blendedStats.p75);

  const fmvLabel = `Estimated Fair Market Value: ${fmvLow.toFixed(2)} – ${fmvHigh.toFixed(2)} (median ~${fmvMedian.toFixed(2)})`;

  if (!(offer.customerOffer > 0)) {

    return emptyResult({ ...matched, fmvLow, fmvMedian, fmvHigh, fmvLabel, message: "Market comps found but no safe trade offer after fees and profit floor — submit with photos for manual review." });

  }

  const staffContext = `Market P25 ${offer.marketP25.toFixed(2)} · Local max ${offer.localMaxOffer.toFixed(2)} · GB max ${offer.gbMaxOffer.toFixed(2)} · ${targetProfit} profit floor`;

  return {

    ok: true, estimateP25: offer.customerOffer, fmvLow, fmvMedian, fmvHigh, fmvLabel,

    soldCount: blendedStats.count, compSources,

    label: `Modular Gunworks Trade-In Offer: up to ~${offer.customerOffer.toFixed(2)}`,

    staffLabel: `Customer ceiling ~${offer.customerOffer.toFixed(2)} (${staffContext})`,

    matchedManufacturer: matched.matchedManufacturer, matchedModel: matched.matchedModel,

    matchedCaliber: matched.matchedCaliber, oaModelId: matched.oaModelId, oaCaliberId: matched.oaCaliberId,

    message: `Soft estimate after typical resale fees (local tax or GunBroker) and a ${targetProfit} profit floor — not a binding offer. Final value after in-person inspection.`,

  };

}

