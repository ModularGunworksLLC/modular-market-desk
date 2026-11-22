/**
 * Single-lot batch evaluation (shared by /api/batch stream + /api/batch/reeval).
 * Always computes Local + GunBroker Max Bid / GO from one OA evaluation.
 */

import { z } from "zod";

import { allInCost } from "@/lib/arbitrage/acquisition";
import { DEAL_DEFAULTS } from "@/lib/arbitrage/constants";
import { round2 } from "@/lib/arbitrage/fees";
import { formatNewDealerWarning } from "@/lib/arbitrage/new-floor";
import { defaultOutboundShip } from "@/lib/arbitrage/shipping";
import {
  computeNextBid,
  normalizeBidIncrements,
  walkAwayLegalBid,
} from "@/lib/auctions/bid-increments";
import type { BatchResultRow } from "@/lib/batch/types";
import { classifyLotTitle, lotKindLabel } from "@/lib/auctions/lot-kind";
import { classifyLotTitle, lotKindLabel } from "@/lib/auctions/lot-kind";
import { sanitizeBatchRowIdentity } from "@/lib/batch/sanitize-identity";
import { runEvaluation } from "@/lib/evaluate-pipeline";
import { inferCaliberFromText, scoreCaliber } from "@/lib/gba/scorer";
import { inferCaliberFromText, scoreCaliber } from "@/lib/gba/scorer";
import { vendorLabel } from "@/lib/tracked-vendors";
import type { EvaluateRequest } from "@/lib/validation";

export { sanitizeBatchRowIdentity } from "@/lib/batch/sanitize-identity";

export const batchRowSchema = z.object({
  rowNumber: z.number().int(),
  lot: z.string().default(""),
  manufacturer: z.string().min(1),
  model: z.string().min(1),
  caliber: z.string().optional().default(""),
  category: z.string().optional().default("handgun"),
  upc: z.string().optional().default(""),
  /** Full auction title for lot-kind + OA resolve context. */
  lotTitle: z.string().optional().default(""),
  currentBid: z.number().nonnegative().nullable().optional(),
  requiredBid: z.number().nonnegative().nullable().optional(),
  bidIncrementAmount: z.number().positive().nullable().optional(),
  buyerPremiumPct: z.number().min(0).max(100).nullable().optional(),
  inboundShip: z.number().nonnegative().nullable().optional(),
});

export const batchBidIncrementBandSchema = z.object({
  upTo: z.number().positive(),
  increment: z.number().positive(),
});

export const batchDefaultsSchema = z
  .object({
    condition: z.enum(["new", "used", "any"]).optional().default("any"),
    buyerPremiumPct: z.number().min(0).max(100).optional().default(DEAL_DEFAULTS.buyerPremiumPct),
    purchaseCardPct: z.number().min(0).max(100).optional().default(DEAL_DEFAULTS.purchaseCardPct),
    inboundShip: z.number().nonnegative().optional().default(0),
    outboundShip: z.number().nonnegative().optional(),
    listingUpgrades: z.number().min(0).max(5).optional().default(DEAL_DEFAULTS.listingUpgrades),
    buyerPaysOutboundShip: z.boolean().optional().default(DEAL_DEFAULTS.buyerPaysOutboundShip),
    buyerPaysCardFee: z.boolean().optional().default(DEAL_DEFAULTS.buyerPaysCardFee),
    targetProfit: z.number().nonnegative().optional().default(DEAL_DEFAULTS.targetProfit),
    minMarginPct: z.number().min(0).optional().default(DEAL_DEFAULTS.minMarginPct),
    /** Kept for API compat; sheet toggle drives Max Bid / GO for this channel. */
    sellChannel: z.enum(["gunbroker", "local"]).optional().default("gunbroker"),
    salesTaxPct: z.number().min(0).max(100).optional().default(DEAL_DEFAULTS.salesTaxPct),
    bidIncrements: z.array(batchBidIncrementBandSchema).optional(),
  })
  .default({});

export type BatchRowInput = z.infer<typeof batchRowSchema>;
export type BatchDefaultsInput = z.infer<typeof batchDefaultsSchema>;

function channelGoAtNext(
  verdict: "GO" | "NO-GO",
  maxBid: number | null,
  nextBid: number | null,
): "GO" | "NO-GO" {
  if (maxBid == null) return "NO-GO";
  if (nextBid != null && nextBid > maxBid + 0.01) return "NO-GO";
  return verdict;
}

export async function evaluateBatchRow(
  rowInput: BatchRowInput,
  defaults: BatchDefaultsInput,
  token: string | null,
): Promise<BatchResultRow> {
  const raw = sanitizeBatchRowIdentity(rowInput);
  const inferCat = (t: string, c: string) => /\bpistol|draco|charger|revolver\b/i.test(t) ? "handgun" : /\b(?:12|16|20|28)\s*ga|410\b/i.test(t) ? "shotgun" : /\b(?:300\s*win|300\s*rum|30-06|30-30|270|243|6\.5\s*creed|223|5\.56|7\.62x|t3x|remington\s*700|mini\s*14|10\/22|axis|vanguard|\bbar\b|\bblr\b|carbine)\b/i.test(t) ? "rifle" : c;
  const row = { ...raw, category: inferCat(`${raw.lotTitle} ${raw.manufacturer} ${raw.model} ${raw.caliber}`, raw.category) };
  const label = `${row.manufacturer} ${row.model}${row.caliber ? ` ${row.caliber}` : ""}`.trim();
  const schedule = normalizeBidIncrements(defaults.bidIncrements);
  const listingHints = {
    requiredBid: row.requiredBid ?? null,
    incrementAmount: row.bidIncrementAmount ?? null,
  };
  const usedListing =
    (listingHints.requiredBid != null && listingHints.requiredBid > 0) ||
    (listingHints.incrementAmount != null && listingHints.incrementAmount > 0);
  const nextBid = computeNextBid(row.currentBid ?? null, schedule, listingHints);
  const buyerPremiumPct = row.buyerPremiumPct ?? defaults.buyerPremiumPct;
  const purchaseCardPct = defaults.purchaseCardPct ?? DEAL_DEFAULTS.purchaseCardPct;
  const inboundShip = row.inboundShip ?? defaults.inboundShip;
  const sellChannel = defaults.sellChannel ?? "gunbroker";

  const allInAtNext =
    nextBid != null
      ? round2(
          allInCost({
            targetAcquisitionCost: nextBid,
            buyerPremiumPct,
            purchaseCardPct,
            inboundShip,
          }),
        )
      : null;
  const allInAtCurrent =
    row.currentBid != null
      ? round2(
          allInCost({
            targetAcquisitionCost: row.currentBid,
            buyerPremiumPct,
            purchaseCardPct,
            inboundShip,
          }),
        )
      : null;

  const base: BatchResultRow = {
    rowNumber: row.rowNumber,
    lot: row.lot,
    label,
    category: row.category,
    currentBid: row.currentBid ?? null,
    nextBid,
    inboundShip,
    allInAtNext,
    allInAtCurrent,
    allInAtMaxGb: null,
    allInAtMaxLocal: null,
    buyerPremiumPct,
    purchaseCardPct,
    sellChannel,
    walkAwayBid: null,
    verdict: null,
    verdictLocal: null,
    verdictGb: null,
    maxBid: null,
    maxBidLocal: null,
    maxBidGb: null,
    walkAway: null,
    netProfitLocal: null,
    netProfitGb: null,
    netProfit: null,
    localProfit: null,
    soldCount: 0,
    soldP25: null,
    soldMedian: null,
    estimatedGrossResale: null,
    grossResaleNote: null,
    decisionP25: null,
    askMedian: null,
    divergence: null,
    dealerFloor: null,
    bestDealer: null,
    newDealerWarning: null,
    headroom: null,
    incrementSource: usedListing ? "listing" : "settings",
    matchNote: "",
    matchScore: null,
    oaCatalog: null,
    webEnrich: null,
    matchWarnings: [],
    error: null,
  };

  const kind = classifyLotTitle(row.lotTitle || label, { category: row.category });
  if (kind !== "firearm") return { ...base, verdict: "NO-GO", matchNote: `Skipped (${lotKindLabel(kind)})` };
  const kind = classifyLotTitle(row.lotTitle || label, { category: row.category });
  if (kind !== "firearm") return { ...base, verdict: "NO-GO", matchNote: `Skipped (${lotKindLabel(kind)})` };
  const actionHammer = nextBid ?? row.currentBid ?? 0;

  const body: EvaluateRequest = {
    workflow: "used",
    usedSubtype: "auction",
    sourceDealer: "",
    manufacturer: row.manufacturer,
    model: row.model,
    upc: row.upc,
    mpn: "",
    caliber: row.caliber,
    category: row.category,
    lotTitle: row.lotTitle || label,
    condition: "used",
    targetAcquisitionCost: actionHammer,
    inboundShip,
    buyerPremiumPct,
    purchaseCardPct,
    outboundShip: defaults.outboundShip ?? defaultOutboundShip(row.category),
    buyerPaysOutboundShip: defaults.buyerPaysOutboundShip,
    buyerPaysCardFee: defaults.buyerPaysCardFee,
    listingUpgrades: defaults.listingUpgrades,
    targetProfit: defaults.targetProfit,
    minMarginPct: defaults.minMarginPct,
    sellChannel,
    salesTaxPct: defaults.salesTaxPct ?? DEAL_DEFAULTS.salesTaxPct,
    autoComps: true,
  };

  try {
    const out = await runEvaluation(body, { persist: true, token });
    const sold = out.result.sold;
    const dealerFloor = out.wholesale.cheapestInStockFirearm;
    const bestDealerName = out.insights.cheapestInStockDealer?.vendorName ?? null;

    const maxBidLocal = sold.count > 0 ? out.result.exits.local.maxBid : null;
    const maxBidGb = sold.count > 0 ? out.result.exits.gunbroker.maxBid : null;
    // Sheet channel drives the paddle / GO — not the max of both.
    const maxBid =
      sellChannel === "gunbroker"
        ? maxBidGb
        : sellChannel === "local"
          ? maxBidLocal
          : maxBidLocal != null || maxBidGb != null
            ? Math.max(maxBidLocal ?? 0, maxBidGb ?? 0)
            : null;

    const walkAway =
      maxBid != null && dealerFloor != null
        ? Math.min(maxBid, dealerFloor)
        : (maxBid ?? dealerFloor);
    const walkAwayBid = walkAwayLegalBid(walkAway, schedule, listingHints);

    const lotCal = row.caliber.trim() || inferCaliberFromText(row.lotTitle || label);
    const calMismatch = Boolean(lotCal && out.catalogMatch?.caliber && scoreCaliber(out.catalogMatch.caliber, { manufacturer: row.manufacturer, model: row.model, caliber: lotCal }) < 40);
    if (calMismatch) out.matchWarnings = ["Caliber mismatch (lot " + lotCal + " vs OA " + out.catalogMatch?.caliber + ") — review before bidding", ...out.matchWarnings];
    const lotCal = row.caliber.trim() || inferCaliberFromText(row.lotTitle || label);
    const calMismatch = Boolean(lotCal && out.catalogMatch?.caliber && scoreCaliber(out.catalogMatch.caliber, { manufacturer: row.manufacturer, model: row.model, caliber: lotCal }) < 40);
    if (calMismatch) out.matchWarnings = ["Caliber mismatch (lot " + lotCal + " vs OA " + out.catalogMatch?.caliber + ") — review before bidding", ...out.matchWarnings];
    const verdictLocal =
      sold.count > 0
        ? channelGoAtNext(out.result.exits.local.verdict, maxBidLocal, nextBid)
        : null;
    const verdictGb =
      sold.count > 0
        ? channelGoAtNext(out.result.exits.gunbroker.verdict, maxBidGb, nextBid)
        : null;
    const verdict =
      sellChannel === "gunbroker"
        ? verdictGb
        : sellChannel === "local"
          ? verdictLocal
          : verdictLocal === "GO" || verdictGb === "GO"
            ? "GO"
            : verdictLocal != null || verdictGb != null
              ? "NO-GO"
              : null;

    const headroom =
      maxBid != null && nextBid != null ? Math.round((maxBid - nextBid) * 100) / 100 : null;

    let estimatedGrossResale: number | null = null;
    let grossResaleNote: string | null = null;
    if (sold.count > 0 && sold.median > 0) {
      estimatedGrossResale = Math.round(sold.median * 100) / 100;
      grossResaleNote = `OA sold median · n=${sold.count}`;
      if (out.webComps?.median != null && out.webComps.median > 0 && out.webComps.count > 0) {
        const d = out.webComps.domainCount;
        grossResaleNote += ` · street asks ~$${Math.round(out.webComps.median)}${
          d > 0 ? ` (${d} domains)` : ""
        }`;
      }
    }

    const newDealerWarning =
      allInAtNext != null
        ? formatNewDealerWarning({
            allInCost: allInAtNext,
            dealerFloor,
            vendorLabel: bestDealerName ? vendorLabel(bestDealerName) : "a distributor",
            allInContext: "at next",
          })
        : null;

    return {
      ...base,
      verdict: calMismatch ? "NO-GO" : verdict,
      verdictLocal: calMismatch ? "NO-GO" : verdictLocal,
      verdictGb: calMismatch ? "NO-GO" : verdictGb,
      maxBid,
      maxBidLocal,
      maxBidGb,
      allInAtMaxGb:
        maxBidGb != null
          ? round2(
              allInCost({
                targetAcquisitionCost: maxBidGb,
                buyerPremiumPct,
                purchaseCardPct,
                inboundShip,
              }),
            )
          : null,
      allInAtMaxLocal:
        maxBidLocal != null
          ? round2(
              allInCost({
                targetAcquisitionCost: maxBidLocal,
                buyerPremiumPct,
                purchaseCardPct,
                inboundShip,
              }),
            )
          : null,
      walkAway,
      walkAwayBid,
      nextBid,
      netProfitLocal: sold.count > 0 ? out.result.exits.local.netProfit : null,
      netProfitGb: sold.count > 0 ? out.result.exits.gunbroker.netProfit : null,
      netProfit: sold.count > 0 ? out.result.exits.local.netProfit : null,
      localProfit: sold.count > 0 ? out.result.exits.local.netProfit : null,
      soldCount: sold.count,
      soldP25: sold.count > 0 ? sold.p25 : null,
      soldMedian: sold.count > 0 ? sold.median : null,
      decisionP25: sold.count > 0 ? sold.p25 : null,
      estimatedGrossResale,
      grossResaleNote,
      askMedian: out.webComps?.median ?? null,
      divergence: out.webComps?.divergence ?? null,
      dealerFloor,
      bestDealer: bestDealerName,
      newDealerWarning,
      headroom,
      matchNote:
        [out.sourceStatus.gba, out.sourceStatus.web, out.sourceStatus.matchWarning]
          .filter(Boolean)
          .join(" · ") || "no comps",
      matchScore: out.catalogMatch?.score ?? null,
      oaCatalog: out.catalogMatch
        ? {
            manufacturer: out.catalogMatch.manufacturer,
            model: out.catalogMatch.model,
            caliber: out.catalogMatch.caliber,
            condition: out.catalogMatch.conditionParam,
            score: out.catalogMatch.score,
          }
        : null,
      webEnrich: out.webComps
        ? {
            phase: out.webComps.enrichPhase ?? "idle",
            canonicalKey: out.webComps.canonicalKey ?? null,
            confidence: out.webComps.confidence,
            count: out.webComps.count,
            domainCount: out.webComps.domainCount,
            median: out.webComps.median,
            agreement: out.webComps.agreement ?? null,
            divergence: out.webComps.divergence ?? null,
          }
        : null,
      matchWarnings: out.matchWarnings ?? [],
      error: null,
    };
  } catch (err) {
    return { ...base, error: err instanceof Error ? err.message : String(err) };
  }
}
