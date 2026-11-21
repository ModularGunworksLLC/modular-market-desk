import { describe, expect, it } from "vitest";

import { classifyLotTitle, isFirearmPricingLot } from "./lot-kind";

describe("classifyLotTitle — ammo", () => {
  it("excludes Winchester / Remington ammo boxes even with brand hints", () => {
    expect(
      classifyLotTitle(
        "Remington Golden Bullet Value Pack Brass Plated Hollow Points, Qty: 525 .22 LR",
      ),
    ).toBe("ammo");
    expect(
      classifyLotTitle("Winchester Dynapoint 22 WIN 45 Grain Hollow Point Copper Plated, Qty: 50"),
    ).toBe("ammo");
    expect(
      classifyLotTitle(
        "Winchester Super X High Brass Game Loads , 2-3/4in, 1-1/4oz, 8 Lead Shot 12ga",
      ),
    ).toBe("ammo");
    expect(classifyLotTitle("IMR 7828 SSC Smokeless Powder, Super Short Cut, 8 lbs")).toBe("ammo");
    expect(classifyLotTitle("Remington Express Buckshot 3in 00BK, Qty: 5/ 12ga")).toBe("ammo");
    expect(classifyLotTitle("American Eagle Automatic 124 Grain Metal Case Bullet 9mm")).toBe(
      "ammo",
    );
  });
});

describe("classifyLotTitle — accessories and non-firearm gear (Pearce CSV examples)", () => {
  it("excludes magazines, parts, furniture, optics, airguns, tins and brand-hint non-firearms", () => {
    // Brand hint non-firearm gear
    expect(classifyLotTitle("Ruger Mini 14 Stock")).toBe("accessory");
    expect(classifyLotTitle("Winchester 1993 Collector Tin")).toBe("other");

    // Parts & Furniture
    expect(classifyLotTitle("AR-15 Buttstock Assembly")).toBe("accessory");
    expect(classifyLotTitle("Carbine Buffer Tube")).toBe("accessory");
    expect(classifyLotTitle("Dust Cover AR15")).toBe("accessory");
    expect(classifyLotTitle("Scope Mount 30mm")).toBe("accessory");
    expect(classifyLotTitle("Precision Mounts Picatinny")).toBe("accessory");
    expect(classifyLotTitle("Scope Rings High")).toBe("accessory");
    expect(classifyLotTitle("Picatinny Rail Section")).toBe("accessory");
    expect(classifyLotTitle("AR15 Charging Handle")).toBe("accessory");
    expect(classifyLotTitle("Drop-in Trigger Group")).toBe("accessory");
    expect(classifyLotTitle("Bolt Carrier Group AR-15")).toBe("accessory");
    expect(classifyLotTitle("Rubber Pistol Grip")).toBe("accessory");

    // Optics & Scopes
    expect(classifyLotTitle("Leupold VX-3HD 3.5-10x40 Scope")).toBe("accessory");
    expect(classifyLotTitle("Athlon Optics Talos 4-16x42")).toBe("accessory");
    expect(classifyLotTitle("Weaver Classic 3-9x40 Riflescope")).toBe("accessory");
    expect(classifyLotTitle("Simmons 4-12x40 Telescopic Sight")).toBe("accessory");
    expect(classifyLotTitle("Viridian Eon 3-9x40")).toBe("accessory");
    expect(classifyLotTitle("Tasco Pronghorn 4x32 Scope")).toBe("accessory");
    expect(classifyLotTitle("Red Dot Sight Reflex")).toBe("accessory");

    // Airguns / BB / Pellet / Replica
    expect(classifyLotTitle("Daisy Air Rifle BB Gun")).toBe("other");
    expect(classifyLotTitle("Crosman CO2 Air Pistol")).toBe("other");
    expect(classifyLotTitle("Gamo Whisper Air Rifle")).toBe("other");
    expect(classifyLotTitle("Airsoft Replica Pistol")).toBe("other");
    expect(classifyLotTitle("Duck Foot Volley Replica")).toBe("other");

    // Memorabilia & Tins
    expect(classifyLotTitle("Music Tin Box Collector")).toBe("other");
    expect(classifyLotTitle("Metal Tin Advertising Sign")).toBe("other");
    expect(classifyLotTitle("Kleanbore Ammunition Box Tin")).toBe("other");
    expect(classifyLotTitle("Playing Card Deck Commemorative")).toBe("other");
  });
});

describe("classifyLotTitle — firearms and guardrails", () => {
  it("keeps complete guns and firearms with accessories after 'with'", () => {
    expect(classifyLotTitle("Taurus GX4")).toBe("firearm");
    expect(classifyLotTitle("Mossberg 88")).toBe("firearm");
    expect(classifyLotTitle("Smith & Wesson SD9")).toBe("firearm");
    expect(classifyLotTitle("Glock 19 Gen5 9mm Pistol")).toBe("firearm");
    expect(classifyLotTitle("Springfield Saint AR-15 5.56 Rifle SN 12345")).toBe("firearm");
    expect(classifyLotTitle("Remington 870 Express 12ga Pump Shotgun")).toBe("firearm");
    expect(classifyLotTitle("Winchester Model 70 Bolt Action .30-06")).toBe("firearm");
    expect(classifyLotTitle("Henry Golden Boy 22 LR")).toBe("firearm");

    // Pearce examples with "with": accessories/non-guns with "with" are rejected, firearms with "with" are accepted
    expect(classifyLotTitle("Palmetto State Armory AR 15 Buffer Tube with Spring")).not.toBe("firearm");
    expect(classifyLotTitle("Viridian EON 4-12x42 AO with Rings")).not.toBe("firearm");
    expect(classifyLotTitle("Remington Official Licensed Product Music Tin with Playing Card Holder")).not.toBe("firearm");

    // Guardrail: real firearms including accessories after "with"
    expect(classifyLotTitle("Remington 700 with Nikon 7mm Rem Mag")).toBe("firearm");
    expect(classifyLotTitle("Kimber Ultra Raptor II with Hard Case .45 ACP")).toBe("firearm");
    expect(classifyLotTitle("S&W M&P FPC with Carrying Case")).toBe("firearm");
  });

  it("isFirearmPricingLot matches classifier", () => {
    expect(isFirearmPricingLot("Taurus GX4")).toBe(true);
    expect(isFirearmPricingLot("Mossberg 88")).toBe(true);
    expect(isFirearmPricingLot("Remington 700 with Nikon 7mm Rem Mag")).toBe(true);
    expect(isFirearmPricingLot("Winchester Super X Game Loads 12ga")).toBe(false);
    expect(isFirearmPricingLot("Ruger Mini 14 Stock")).toBe(false);
  });
});
