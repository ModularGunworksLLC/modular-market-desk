/**
 * Pure trade-in offer math (auction max-bid engine, no buyer premium).
 * Safe for client and server. Async comps live in estimate.ts.
 */

import { round2 } from "@/lib/arbitrage/fees";
import { maxBid } from "@/lib/arbitrage/maxBid";
import { routeGunBroker, routeLocalAlabama } from "@/lib/arbitrage/routes";

/** Default target net profit for trade-ins when env is unset. */
export const TRADE_IN_TARGET_PROFIT_DEFAULT = 100;

/** Public soft-estimate footnote (no em dashes, no profit/percent jargon). */
export const TRADE_IN_CUSTOMER_MESSAGE =
  "Soft estimate after typical resale fees, not a binding offer. Final value after in-person inspection.";

export function tradeInTargetProfit(): number {
  const raw = process.env.TRADE_IN_TARGET_PROFIT;
  if (raw == null || raw.trim() === "") return TRADE_IN_TARGET_PROFIT_DEFAULT;
  const v = Number(raw);
  return Number.isFinite(v) && v >= 0 ? v : TRADE_IN_TARGET_PROFIT_DEFAULT;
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
  const bidParams = {
    targetProfit: params.targetProfit,
    minMarginPct: params.minMarginPct,
    inboundShip: 0,
    buyerPremiumPct: 0,
  };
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
