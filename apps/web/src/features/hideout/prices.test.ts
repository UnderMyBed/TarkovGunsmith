import { describe, expect, it } from "vitest";
import type { PriceTable } from "@tarkov/data";
import { profileAt } from "../../test/ammo.js";
import { bestSale, fleaFee, purchase } from "./prices.js";
import { DESIGN_GATE, DESIGN_LEVELS, itemId, logOf, PRICES, see } from "./testing.js";
import { whereToFind, whereToGet } from "./where.js";

const buying = (name: string, over: Parameters<typeof see>[0] = {}) =>
  purchase(see(over), itemId(name));
const where = (name: string, over: Parameters<typeof see>[0] = {}) =>
  whereToGet(see(over), itemId(name));

/** The prices without an item's listing: nobody lists it, or upstream said nothing of it. */
function without(name: string, isKnown: boolean): PriceTable {
  const { [itemId(name)]: _, ...items } = PRICES.items;
  return {
    ...PRICES,
    items: isKnown ? { ...items, [itemId(name)]: [null, null, null] } : items,
  };
}
const noFlea = { ...DESIGN_GATE, flea: false };

describe("the cheapest way to buy", () => {
  it("is the flea or a trader, whichever asks less", () => {
    expect(buying("Bundle of wires")).toEqual({
      state: "priced",
      seller: "Flea",
      priceRUB: 35_000,
    });
    expect(buying("Aseptic bandage")).toMatchObject({ seller: "Therapist", priceRUB: 2_187 });
  });

  it("takes the trader at their level, and the flea at the item's", () => {
    const akm = "Kalashnikov AKM 7.62x39 assault rifle";
    expect(buying(akm)).toMatchObject({ seller: "Prapor" });
    expect(
      buying(akm, { gate: { ...DESIGN_GATE, ...profileAt(1), level: 25, flea: true } }),
    ).toMatchObject({ seller: "Flea" });
    expect(buying(akm, { gate: { ...profileAt(1), level: 24, flea: true } })).toEqual({
      state: "none",
    });
  });

  it("asks for a quest only of a profile that keeps track of them", () => {
    const camera = "WI-FI Camera";
    const quest = { ...DESIGN_GATE, completedQuests: ["informed-means-armed"] };
    expect(buying(camera)).toMatchObject({ seller: "Flea" });
    expect(buying(camera, { gate: quest })).toMatchObject({ seller: "Mechanic" });
    expect(buying(camera, { gate: { ...DESIGN_GATE, mode: "basic" } })).toMatchObject({
      seller: "Mechanic",
    });
    expect(buying(camera, { gate: null })).toMatchObject({ seller: "Mechanic" });
  });

  it("opens everything without a profile", () => {
    expect(buying("LEDX Skin Transilluminator", { gate: null })).toMatchObject({
      priceRUB: 530_000,
    });
  });

  it("says a price isn't known rather than that it can't be bought", () => {
    const wires = "Bundle of wires";
    expect(buying(wires, { prices: null })).toEqual({ state: "unpriced", seller: "Flea" });
    expect(buying("Aseptic bandage", { prices: null })).toEqual({
      state: "unpriced",
      seller: "Therapist LL1",
    });
    expect(buying(wires, { prices: without(wires, false) })).toMatchObject({ state: "unpriced" });
    expect(buying(wires, { prices: without(wires, true) })).toEqual({ state: "none" });
  });

  it("knows what a rouble costs, and nothing of an item that isn't in the data", () => {
    expect(buying("Roubles", { prices: null })).toMatchObject({ priceRUB: 1 });
    expect(purchase(see(), "gone")).toEqual({ state: "none" });
  });
});

describe("where to get an item", () => {
  it("names the seller and the price, or what it waits for", () => {
    expect(where("Bundle of wires")).toBe("Flea ₽35,000");
    expect(where("LEDX Skin Transilluminator")).toBe("On the flea at level 35");
    expect(where("Advanced current converter")).toBe("Find it or trade for it");
  });

  it("doesn't send a player without the flea there", () => {
    expect(where("LEDX Skin Transilluminator", { gate: noFlea })).toBe("Find it or trade for it");
    expect(where("Bundle of wires", { gate: noFlea })).toBe("Craft it in your Workbench");
    const low = { ...noFlea, ...profileAt(1), flea: false };
    expect(where("TP-200 TNT brick", { gate: low })).toBe("Prapor LL2");
  });

  it("doesn't name a trader who wants a quest done first", () => {
    expect(where("WI-FI Camera", { gate: noFlea })).toBe("Find it or trade for it");
  });

  it("names the seller alone while prices aren't there", () => {
    expect(where("Bundle of wires", { prices: null })).toBe("Flea");
    expect(where("LEDX Skin Transilluminator", { prices: null })).toBe("On the flea at level 35");
  });

  it("doesn't send anyone to the flea for what nobody lists", () => {
    const ledx = "LEDX Skin Transilluminator";
    expect(where(ledx, { prices: without(ledx, true) })).toBe("Find it or trade for it");
  });

  it("says who can craft one that has to be found in raid", () => {
    expect(whereToFind(see(), itemId("Capacitors"))).toBe(
      "Found in raid only. Your Workbench can craft it",
    );
    expect(whereToFind(see(), itemId("Car battery"))).toBe("Found in raid only");
  });
});

describe("selling", () => {
  // Worked out apart from this code when the design's facts were checked.
  it.each([
    ["Bundle of wires", 8, 35_822.03430150643],
    ["Capacitors", 6, 22_715.260786896026],
    ["Aseptic bandage", 6, 1_201.2019376651074],
    ["Bottle of Fierce Hatchling moonshine", 1, 17_616.694191319686],
  ])("keeps the flea's fee for %s ×%i", (name, count, fee) => {
    expect(bestSale(see(), itemId(name), count)?.feeRUB).toBeCloseTo(fee, 6);
  });

  it("charges 10% for a price that is exactly what the item is worth", () => {
    expect(fleaFee(1_000, 1_000, 3)).toBeCloseTo(300, 9);
  });

  it("charges 30% less with the Intelligence Center at level 3", () => {
    const at = (level: number) =>
      bestSale(
        see({ log: logOf({ ...DESIGN_LEVELS, "intelligence-center": level }) }),
        itemId("Bundle of wires"),
        8,
      )!.feeRUB;
    expect(at(3) / at(2)).toBeCloseTo(0.7, 9);
  });

  it("goes to the trader when the flea is shut, or keeps too much", () => {
    expect(bestSale(see({ gate: noFlea }), itemId("Capacitors"), 6)).toEqual({
      trader: "mechanic",
      priceRUB: 6_600,
      feeRUB: 0,
    });
    const drill = "Bulbex cable cutter";
    expect(bestSale(see(), itemId(drill), 1)).toMatchObject({ trader: "mechanic" });
  });

  it("weighs the flea's price after its fee", () => {
    // Mechanic pays 1,100. A listing at 1,300 is more, and less once the flea has its share.
    const at = (listing: number) => {
      const items = {
        ...PRICES.items,
        [itemId("Capacitors")]: [listing, null, 45] as const,
      };
      return bestSale(see({ prices: { ...PRICES, items } }), itemId("Capacitors"), 1);
    };
    expect(at(1_300)).toMatchObject({ trader: "mechanic", priceRUB: 1_100 });
    expect(at(1_500)).toMatchObject({ trader: null, priceRUB: 1_500 });
  });

  it("isn't known without prices, and isn't there when nobody takes it", () => {
    expect(bestSale(see({ prices: null }), itemId("Capacitors"), 6)).toBeNull();
    expect(bestSale(see(), itemId("Station 14-4 KORD Arshavin K. pass (Restored)"), 1)).toBeNull();
    expect(bestSale(see(), "gone", 1)).toBeNull();
  });
});
