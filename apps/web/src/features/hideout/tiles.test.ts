import { describe, expect, it } from "vitest";
import type { profileAt } from "../../test/ammo.js";
import { needsOf } from "./needs.js";
import type { QuestNeeds } from "./quest-needs.js";
import {
  counts,
  DESIGN_LEVELS,
  DESIGN_LOG,
  itemId,
  logOf,
  PRICES,
  see,
  upgrade,
} from "./testing.js";
import { itemTiles, type ItemTile } from "./tiles.js";
import { scopeUpgrades } from "./upgrades.js";

const next = (view = see(), kept: string | null = null) =>
  itemTiles(view, scopeUpgrades(view, "next"), kept);
const shown = (tiles: readonly ItemTile[], count = tiles.length) =>
  tiles.slice(0, count).map(({ name, text, progress }) => `${name} | ${text} | ${progress}`);

describe("the items to get", () => {
  it("are those of the design for its player", () => {
    const { find, buy, costText } = next();
    expect(find).toHaveLength(14);
    expect(shown(find, 6)).toEqual([
      "Capacitors | You can craft it. Illumination 3 | 2/7",
      "Light bulb | You can craft it. Cultist Circle 1 | 2/5",
      "Electric motor | You can craft it. Vents 3 | 2/4",
      "Car battery | Vents 3 | 1/4",
      "Phase control relay | Heating 3 | 0/4",
      "Can of white salt | Cultist Circle 1 | 0/3",
    ]);
    expect(buy).toHaveLength(20);
    expect(shown(buy, 4)).toEqual([
      "LEDX Skin Transilluminator | On the flea at level 35 | 0/1",
      "Bundle of wires | Flea ₽35,000 | 13/46",
      "Radiator helix | Flea ₽66,666 | 0/10",
      "Corrugated hose | Flea ₽59,000 | 2/10",
    ]);
    expect(buy[1]?.label).toBe("Bundle of wires, you have 13 of 46");
    expect(costText).toBe(
      "At least ₽5.3 million for what you can buy now. 1 item you can’t buy yet. Plus ₽9.6 million in cash to build.",
    );
  });

  it("count the ones found in raid and the others apart", () => {
    const view = see({ log: logOf(DESIGN_LEVELS, counts("9 Capacitors*")) });
    const needs = needsOf(view, [upgrade("Illumination 3"), upgrade("Rest Space 3")]);
    const capacitors = itemId("Capacitors");
    expect(needs.get(`${capacitors}:fir`)).toMatchObject({ count: 7, have: 7 });
    expect(needs.get(capacitors)).toMatchObject({ count: 5, have: 0 });
  });

  it("stay while chosen, and are gone otherwise, when the player has them all", () => {
    const view = see({
      log: { ...DESIGN_LOG, items: { ...DESIGN_LOG.items, ...counts("50 Bundle of wires") } },
    });
    const names = (kept: string | null) => next(view, kept).buy.map(({ name }) => name);
    expect(names(null)).not.toContain("Bundle of wires");
    expect(names(itemId("Bundle of wires"))[1]).toBe("Bundle of wires");
  });

  it("say what quests want on top", () => {
    const need = (...quests: string[]): QuestNeeds => {
      const item = itemId("Car battery");
      const each = quests.map((name) => ({ slug: name, name, count: 2 }));
      return new Map([[item, { item, name: "", count: 2 * quests.length, quests: each }]]);
    };
    const battery = (questNeeds: QuestNeeds) =>
      next(see({ questNeeds })).find.find(({ name }) => name === "Car battery")?.text;
    expect(battery(need("A"))).toBe("Vents 3, plus 2 for a quest");
    expect(battery(need("A", "B"))).toBe("Vents 3, plus 4 for quests");
  });
});

describe("what they cost", () => {
  it("is never given as a sum without prices, and they keep one order", () => {
    const { buy, find, costText } = next(see({ prices: null }));
    expect(costText).toBe(
      "No prices right now, so the cost isn’t known. 1 item you can’t buy yet. Plus ₽9.6 million in cash to build.",
    );
    expect(buy[0]?.name).toBe("LEDX Skin Transilluminator");
    expect(buy[1]?.text).toBe("Flea");
    expect(shown(find)).toEqual(shown(next().find));
  });

  it("says when one item has no price, and puts it last", () => {
    const wires = itemId("Bundle of wires");
    const { [wires]: _, ...items } = PRICES.items;
    const { buy, costText } = next(see({ prices: { ...PRICES, items } }));
    expect(costText).toMatch(/^At least ₽[\d.]+ million, and 1 item has no price\. 1 item you/);
    expect(buy.at(-1)?.name).toBe("Bundle of wires");
  });

  it("names money it can't turn into roubles", () => {
    const cost = (gate: ReturnType<typeof profileAt> | null, prices: typeof PRICES | null) => {
      const view = see({ gate, prices, log: logOf({}) });
      return itemTiles(view, [upgrade("Solar Power 1"), upgrade("Vents 1")]).costText;
    };
    expect(cost(null, null)).toContain("Plus ₽25,000 and €25,000 in cash to build.");
    expect(cost(null, PRICES)).toContain("Plus ₽4.7 million in cash to build.");
  });

  it("is nothing when there is nothing to buy", () => {
    expect(itemTiles(see(), []).costText).toBe("Nothing you can buy now.");
    expect(itemTiles(see(), [upgrade("Vents 1")]).costText).toBe(
      "Nothing you can buy now. Plus ₽25,000 in cash to build.",
    );
  });
});

it("leaves room for the cost while prices load, whatever it will be", () => {
  const upgrades = scopeUpgrades(see(), "next");
  const loading = itemTiles(see({ prices: null }), upgrades);
  expect(loading.costRoom).toEqual([
    "At least ₽888.8 million for what you can buy now. 20 items you can’t buy yet. Plus ₽888.8 million in cash to build.",
    "At least ₽888.8 million, and 20 items have no price. 20 items you can’t buy yet. Plus ₽888.8 million in cash to build.",
  ]);
  const { [itemId("Bundle of wires")]: _, ...some } = PRICES.items;
  for (const prices of [PRICES, { ...PRICES, items: some }, { items: {}, trader: {} }]) {
    const { costText, costRoom } = itemTiles(see({ prices }), upgrades);
    expect(costRoom).toEqual(loading.costRoom);
    expect(
      costRoom.some((room) => room.length >= costText.length),
      costText,
    ).toBe(true);
  }
  expect(itemTiles(see({ prices: null }), []).costRoom).toEqual(["Nothing you can buy now."]);
});
