import { describe, expect, it } from "vitest";
import { profileAt } from "../../test/ammo.js";
import {
  BOOK,
  counts,
  DATA,
  DESIGN_LEVELS,
  itemId,
  logOf,
  PRICES,
  see,
  upgrade,
} from "./testing.js";
import { hideoutBook } from "./book.js";
import { cutGroups, nothingFound, searchGroups, upgradeGroups, type ListGroup } from "./groups.js";
import { itemRow, upgradeRow } from "./rows.js";
import type { Scope } from "./upgrades.js";

const everything = Object.fromEntries(DATA.stations.map((s) => [s.slug, s.levels.length]));
const line = (view: ReturnType<typeof see>, name: string) => {
  const { level, text, cost, more, progress } = upgradeRow(view, upgrade(name));
  return [level, text, cost + more, progress].join(" | ");
};
const keys = ({ entries }: ListGroup) => entries.map(({ key }) => key);
const titles = (scope: Scope, view = see()) =>
  upgradeGroups(view, scope).map(({ title, count }) => `${title} ${count}`);

describe("the Upgrades list", () => {
  it("is the design's for its player", () => {
    expect(titles("next")).toEqual([
      "Ready to build 2",
      "Missing items 10",
      "Locked behind other stations 14",
      "Only during the winter event 1",
    ]);
    const [ready, missing, locked] = upgradeGroups(see(), "next");
    expect(keys(ready!)).toEqual(["rest-space 3", "defective-wall 4"]);
    expect(keys(missing!).slice(0, 3)).toEqual(["lavatory 3", "illumination 3", "heating 3"]);
    expect(keys(locked!).slice(0, 3)).toEqual(["security 3", "shooting-range 2", "library 1"]);
  });

  it("splits the way to a goal into now and then, in the order to build", () => {
    const [now, then] = upgradeGroups(see(), upgrade("Bitcoin Farm 3"));
    expect([now?.count, then?.count]).toEqual([4, 7]);
    expect(keys(then!).at(-1)).toBe("bitcoin-farm 3");
  });

  it("holds everything left, and a finished hideout", () => {
    expect(titles("all")).toContain("Locked behind other upgrades 27");
    expect(titles("next", see({ log: logOf(everything) }))).toEqual(["Finished 27"]);
  });

  it("starts with what needs no other station", () => {
    expect(keys(upgradeGroups(see({ log: logOf() }), "next")[0]!)).toEqual(["vents 1"]);
  });
});

describe("a row", () => {
  it("says what is missing, what it costs, and how far along it is", () => {
    const view = see();
    expect(line(view, "Rest Space 3")).toBe(
      "level 3 | You have every item. Takes 2 hours |  | Ready",
    );
    expect(line(view, "Lavatory 3")).toBe(
      "level 3 | Missing Corrugated hose ×8 and Xenomorph sealing foam ×6 | ₽832,000 to go | 2 of 4",
    );
    expect(line(view, "Medstation 3")).toBe(
      "level 3 | Missing Bottle of saline solution ×10 and 2 more. Check you have Vitality 3 | ₽950,000 + 2 to find | 0 of 3",
    );
    expect(line(view, "Library 1")).toBe(
      "level 1 | Needs Rest Space 3 | ₽863,000 + 3 to find | 0 of 6",
    );
    expect(line(view, "Christmas Tree 1")).toMatch(/\| 3 to find \| 0 of 3$/);
    expect(line(view, "Vents 2")).toBe(" | Level 2 of 3 |  | ");
  });

  it("names a trader whose level is missing", () => {
    expect(line(see({ gate: profileAt(1) }), "Heating 3")).toContain("| Needs Ragman LL2 |");
  });

  it("asks the player to check a trader a profile has no level for", () => {
    const stations = DATA.stations.map((one) =>
      one.slug === "vents"
        ? {
            ...one,
            levels: one.levels.map((l) => ({ ...l, traders: [{ trader: "ref", level: 2 }] })),
          }
        : one,
    );
    const book = hideoutBook({ ...DATA, stations });
    expect(upgradeRow(see({ book }), upgrade("Vents 3", book)).text).toContain(
      "Check you have Strength 2, Ref LL2",
    );
  });

  it("says when there are no items and no build time", () => {
    const view = see({ log: logOf({ medstation: 1, "water-collector": 1 }) });
    expect(line(view, "Defective Wall 1")).toBe(
      "level 1 | Needs no items. No build time |  | Ready",
    );
  });

  it("knows there is a cost before prices do", () => {
    const has = (name: string, prices: typeof PRICES | null) =>
      upgradeRow(see({ prices }), upgrade(name)).hasCost;
    for (const prices of [PRICES, null]) {
      expect(
        ["Lavatory 3", "Christmas Tree 1", "Vents 2"].map((name) => has(name, prices)),
      ).toEqual([true, false, false]);
    }
  });

  it("gives no cost without prices, and says when one is missing", () => {
    expect(line(see({ prices: null }), "Medstation 3")).toMatch(/\| 2 to find \| 0 of 3$/);
    expect(line(see({ prices: null }), "Lavatory 3")).toMatch(/\| {2}\| 2 of 4$/);
    const { [itemId("Xenomorph sealing foam")]: _, ...items } = PRICES.items;
    expect(line(see({ prices: { ...PRICES, items } }), "Lavatory 3")).toContain(
      "₽472,000 + 1 with no price",
    );
  });
});

describe("a search", () => {
  const found = (query: string, view = see()) =>
    searchGroups(view, query).map((one) => [one.title, ...keys(one)]);

  it("finds stations at their next level, or their last, and items", () => {
    expect(found("rack")).toEqual([["Stations", "weapon-rack 1", "gear-rack 1"]]);
    expect(found("library", see({ log: logOf({ library: 1 }) }))[0]).toEqual([
      "Stations",
      "library 1",
    ]);
    expect(found("WIRES")).toEqual([
      ["Items your hideout or quests need", itemId("Bundle of wires")],
    ]);
  });

  it("finds the level asked for, as upgrades are named here and in the game", () => {
    expect(found("bitcoin farm 3")).toEqual([["Stations", "bitcoin-farm 3"]]);
    for (const query of [
      "vents 3",
      "Vents level 3",
      "vents3",
      "vents lvl 3",
      "Vents lv 3",
      "vents lvl3",
    ]) {
      expect(found(query), query).toEqual([["Stations", "vents 3"]]);
    }
    // Built already.
    expect(found("vents 1")).toEqual([["Stations", "vents 1"]]);
    // The next one, as for the name alone, when there is no such level.
    for (const query of ["vents 9", "vents lvl 0"]) {
      expect(found(query), query).toEqual([["Stations", "vents 3"]]);
    }
    expect(found("level 3")).toEqual([]);
  });

  it("finds an item only a quest needs", () => {
    const quests = [{ slug: "q", name: "Special Equipment", count: 2 }];
    const questNeeds = new Map([["x", { item: "x", name: "Virtex processor", count: 2, quests }]]);
    const view = see({ questNeeds });
    expect(found("virtex", view)).toEqual([["Items your hideout or quests need", "x"]]);
    expect(itemRow(view, "x")).toEqual({
      name: "Virtex processor",
      text: "“Special Equipment”",
      progress: "",
    });
  });

  it("says how many of an item are there, over everything left", () => {
    const view = see({ log: logOf(DESIGN_LEVELS, counts("3 Car battery*")) });
    expect(itemRow(view, itemId("Car battery"))).toEqual({
      name: "Car battery",
      text: "Vents 3",
      progress: "3/4",
    });
  });

  it("finds nothing for marks alone, or what nothing needs", () => {
    expect(found("  ")).toEqual([]);
    expect(found("zzz")).toEqual([]);
    expect(nothingFound(" zzz ")).toBe(
      "Nothing left to build needs “zzz”, and no station has that name.",
    );
  });
});

describe("cutting a long list", () => {
  const groups = upgradeGroups(see(), "next");
  it("keeps the first rows and every group's own count", () => {
    const cut = cutGroups(groups, 5);
    expect(cut.groups.map(({ entries, count }) => [entries.length, count])).toEqual([
      [2, 2],
      [3, 10],
    ]);
    expect([cut.total, cut.isCut]).toEqual([27, true]);
  });
  it("keeps all of a short one, or when asked to", () => {
    expect(cutGroups(groups, 60).isCut).toBe(false);
    expect(cutGroups(groups, null)).toEqual({ groups, total: 27, isCut: false });
  });
});

it("reads a station it has no words for", () => {
  expect(BOOK.stations.has("sauna")).toBe(false);
  expect(() => see({ log: logOf({ sauna: 3 }, { gone: 4 }) })).not.toThrow();
});
