import { describe, expect, it } from "vitest";

import {
  TRADE_IN_CUSTOMER_MESSAGE,
  TRADE_IN_TARGET_PROFIT_DEFAULT,
  tradeInOfferFromMarketP25,
} from "./offer";

describe("tradeInOfferFromMarketP25", () => {
  it("shows min(Local, GB) max offer at $100 profit for P25 $482", () => {
    const offer = tradeInOfferFromMarketP25({
      marketP25: 482,
      targetProfit: 100,
      minMarginPct: 0,
      salesTaxRate: 0.09,
      outboundShip: 30,
      listingUpgrades: 3,
      buyerPaysOutboundShip: true,
      buyerPaysCardFee: true,
    });

    expect(offer.localNet).toBe(442.2);
    expect(offer.gbNet).toBe(446.72);
    expect(offer.localMaxOffer).toBe(342.2);
    expect(offer.gbMaxOffer).toBe(346.72);
    expect(offer.customerOffer).toBe(342.2);
  });

  it("still picks Local when 15% margin binds less tightly than $100 profit", () => {
    const offer = tradeInOfferFromMarketP25({
      marketP25: 482,
      targetProfit: 100,
      minMarginPct: 15,
      salesTaxRate: 0.09,
      outboundShip: 30,
      listingUpgrades: 3,
      buyerPaysOutboundShip: true,
      buyerPaysCardFee: true,
    });
    expect(offer.customerOffer).toBe(342.2);
  });

  it("returns 0 when nets cannot clear the profit floor", () => {
    const offer = tradeInOfferFromMarketP25({
      marketP25: 50,
      targetProfit: 100,
      minMarginPct: 0,
      salesTaxRate: 0.09,
      outboundShip: 30,
      listingUpgrades: 3,
      buyerPaysOutboundShip: true,
      buyerPaysCardFee: true,
    });
    expect(offer.customerOffer).toBe(0);
  });

  it("matches Emissary-style P25 $600 at $100 profit (~$450)", () => {
    const offer = tradeInOfferFromMarketP25({
      marketP25: 600,
      targetProfit: TRADE_IN_TARGET_PROFIT_DEFAULT,
      minMarginPct: 15,
      salesTaxRate: 0.09,
      outboundShip: 30,
      listingUpgrades: 3,
      buyerPaysOutboundShip: true,
      buyerPaysCardFee: true,
    });
    expect(offer.customerOffer).toBe(450.46);
  });

  it("customer disclaimer has no em dash", () => {
    expect(TRADE_IN_CUSTOMER_MESSAGE).toBe(
      "Soft estimate after typical resale fees, not a binding offer. Final value after in-person inspection.",
    );
    expect(TRADE_IN_CUSTOMER_MESSAGE.includes("\u2014")).toBe(false);
  });
});
