import { describe, expect, it } from "vitest";
import { craftDetails } from "./craft-details.js";
import { awayFor, craftGroups, craftStations, noCrafts } from "./craft-groups.js";
import { craftState, craftSum } from "./crafts.js";
import { craftRow } from "./rows.js";
import {
  craft,
  DATA,
  DESIGN_GATE,
  DESIGN_LEVELS,
  itemId,
  logOf,
  PRICES,
  see,
  upgrade,
} from "./testing.js";

type View = ReturnType<typeof see>;
const built = see({
  log: logOf(Object.fromEntries(DATA.stations.map((s) => [s.slug, s.levels.length]))),
});
const list = (view: View, over: Partial<Parameters<typeof craftGroups>[1]> = {}) =>
  craftGroups(view, { seconds: 28_800, station: null, query: "", ...over }).map(
    ({ title, entries }) => [
      title,
      ...entries.map((one) => (one.kind === "craft" ? craftRow(view, one.craft, false).name : "")),
    ],
  );
const row = (name: string, view = see(), isWanted = false) => {
  const { text, time, profit } = craftRow(view, craft(name), isWanted);
  return [text, time, profit].join(" | ");
};

describe("whether a craft can be started", () => {
  it("waits for its station, then for a quest as a trader's offer does", () => {
    const battery = craft("Car battery");
    expect(craftState(see(), craft("LEDX Skin Transilluminator"))).toBe("level");
    expect(craftState(see(), battery)).toBe("quest");
    const states = [
      { ...DESIGN_GATE, completedQuests: ["car-repair"] },
      { ...DESIGN_GATE, mode: "basic" as const },
      null,
    ].map((gate) => craftState(see({ gate }), battery));
    expect(states).toEqual(["ready", "ready", "ready"]);
    expect(
      craftState(see({ gate: null }), craft("Station 14-4 KORD Arshavin K. pass (Restored)")),
    ).toBe("questItem");
  });
});

describe("what a craft brings in", () => {
  // Worked out apart from this code when the design's facts were checked.
  it.each([
    ["Bundle of wires", 154_177.9656984936],
    ["Capacitors", 45_507.73921310398],
    ["Light bulb", -34_716.009760949295],
    ["Electric motor", -102_209.70016276345],
    ["Scav backpack", -10_098.955573038886],
    ["Emergency Water Ration", 5_611.403571163188],
  ])("is right for %s, whose tools come back", (name, profit) => {
    expect(craftSum(see(), craft(name)).profitRUB).toBeCloseTo(profit, 6);
  });

  it("isn't known when a part can't be bought, has no price, or nobody buys it", () => {
    const ledx = craftSum(see(), craft("LEDX Skin Transilluminator"));
    expect([ledx.unbuyable.length, ledx.profitRUB]).toEqual([2, null]);
    const { [itemId("Power cord")]: _, ...items } = PRICES.items;
    const wires = craftSum(see({ prices: { ...PRICES, items } }), craft("Bundle of wires"));
    expect([wires.unpriced.length, wires.profitRUB]).toEqual([1, null]);
    const pass = craftSum(see(), craft("Station 14-4 KORD Arshavin K. pass (Restored)"));
    expect([pass.sale, pass.profitRUB]).toEqual([null, null]);
  });
});

describe("the Crafts list", () => {
  it("starts with the best of each station, then what is needed found in raid", () => {
    const groups = list(see());
    expect(groups.slice(0, 2)).toEqual([
      ["Best to start in each station", "Bundle of wires ×8", "Emergency Water Ration ×2"],
      ["Makes found-in-raid items you need", "Capacitors ×6", "Light bulb ×4", "Electric motor"],
    ]);
    expect(groups.map(([title]) => title).slice(2)).toEqual(["Also possible", "Locked"]);
  });

  it("only counts what is done by then", () => {
    const groups = list(see(), { seconds: 3_600 });
    expect(groups.find(([title]) => title === "Takes longer than that")).toContain(
      "Bundle of wires ×8",
    );
    expect(groups[1]).toEqual(["Makes found-in-raid items you need", "Light bulb ×4"]);
  });

  it("names no best one without prices, and keeps one order by station", () => {
    const view = see({ prices: null });
    const groups = list(view);
    expect(groups[0]?.[0]).toBe("Makes found-in-raid items you need");
    expect(row("Bundle of wires", view)).toBe("Workbench. You need 33 more | 1 h 58 min | ");
    expect(groups[1]?.slice(0, 2)).toEqual([
      "Also possible",
      "Kalashnikov AKM 7.62x39 assault rifle",
    ]);
    expect(groups[1]?.at(-1)).toBe("Emergency Water Ration ×2");
    const turned = { ...DATA, crafts: [...DATA.crafts].reverse() };
    const again = see({ prices: null, book: { ...view.book, data: turned } });
    expect(list(again)).toEqual(groups);
  });

  it("never takes a trader's price for the market's", () => {
    const wires = itemId("Bundle of wires");
    const cord = itemId("Power cord");
    const prices = {
      ...PRICES,
      items: {
        ...PRICES.items,
        [wires]: [null, null, null] as const,
        [cord]: [1, null, 50] as const,
      },
    };
    const view = see({ prices });
    const sum = craftSum(view, craft("Bundle of wires"));
    expect(sum).toMatchObject({ lacksFleaPrice: true, sale: { trader: "mechanic" } });
    expect(sum.profitRUB).toBe(8 * 3_256 - 2);
    const groups = list(view);
    expect(groups[0]).toEqual([
      "Best to start in each station",
      "Capacitors ×6",
      "Emergency Water Ration ×2",
    ]);
    // After every craft whose profit is the market’s, and before those with none to show.
    expect(groups.find(([title]) => title === "Also possible")?.slice(-3)).toEqual([
      "Bundle of wires ×8",
      "Power cord ×2",
      "Corrugated hose ×2",
    ]);
    expect(craftDetails(view, craft("Bundle of wires")).few).toBe(
      "No flea price, so this is what Mechanic pays.",
    );
    // A trader's price can make a loss of what the market would pay for.
    expect(craftRow(view, craft("Bundle of wires"), false)).toMatchObject({
      profit: "No flea price",
      tone: "none",
    });
    // Nor is it best where it is the only one that brings anything in.
    const water = {
      ...PRICES.items,
      [itemId("Emergency Water Ration")]: [null, null, null] as const,
      [itemId("Pack of Grand juice")]: [1, null, 50] as const,
    };
    const ration = see({ prices: { ...PRICES, items: water } });
    expect(craftSum(ration, craft("Emergency Water Ration")).profitRUB).toBeGreaterThan(0);
    expect(list(ration)[0]).toEqual(["Best to start in each station", "Bundle of wires ×8"]);
    const shut = see({ prices, gate: { ...DESIGN_GATE, flea: false } });
    expect(craftSum(shut, craft("Bundle of wires")).lacksFleaPrice).toBe(false);
  });

  it("puts what waits for a quest after what waits for a level", () => {
    const locked = list(see()).at(-1)!;
    expect(locked.slice(-2)).toEqual([
      "Car battery ×5",
      "Station 14-4 KORD Arshavin K. pass (Restored)",
    ]);
  });

  it("finds crafts by what they make or use, at one station or all", () => {
    expect(list(see(), { query: "power cord" })).toEqual([
      ["You can start these", "Bundle of wires ×8", "Power cord ×2"],
    ]);
    expect(list(see(), { query: "wires", station: "lavatory" })).toEqual([
      ["You can start these", "Corrugated hose ×2"],
    ]);
    expect(list(see(), { query: "zzz" })).toEqual([]);
    expect(list(see(), { query: "-" })).toEqual([]);
    expect([noCrafts(" zzz"), noCrafts("")]).toEqual([
      "No craft makes or uses “zzz”.",
      "No crafts here.",
    ]);
  });

  it("offers the stations that have crafts, and time enough for a chosen one", () => {
    expect(craftStations(see()).map(({ slug }) => slug)).toEqual([
      ...["workbench", "medstation", "lavatory", "water-collector"],
      ...["intelligence-center", "booze-generator"],
    ]);
    expect(awayFor(craft("Bundle of wires"), 3_600)).toBe(28_800);
    expect(awayFor(craft("LEDX Skin Transilluminator"), 3_600)).toBe(86_400);
    expect(awayFor(craft("Bundle of wires"), 86_400)).toBe(86_400);
  });
});

describe("a craft's row", () => {
  it("says why it is locked, who needs it, or what can't be bought", () => {
    expect(row("LEDX Skin Transilluminator")).toBe("Needs Medstation 3 | 33 h 20 min | ");
    expect(row("Car battery")).toContain("Workbench. Finish “Car Repair” first |");
    expect(row("Station 14-4 KORD Arshavin K. pass (Restored)")).toContain("Needs a quest item");
    expect(row("Capacitors", see(), true)).toBe(
      "Workbench. 5 for Illumination 3 | 2 h 4 min | +₽45,508",
    );
    expect(row("Light bulb")).toBe("Workbench | 1 hour | −₽34,716");
    expect(row("LEDX Skin Transilluminator", built)).toContain(
      "Medstation. You can’t buy UHF RFID Reader and Microcontroller board",
    );
  });

  it("names the quests that want it", () => {
    const item = itemId("Scav backpack");
    const quests = [{ slug: "q", name: "Big Sale", count: 2 }];
    const view = see({ questNeeds: new Map([[item, { item, name: "", count: 2, quests }]]) });
    expect(row("Scav backpack", view, true)).toContain("Lavatory. 2 for “Big Sale” |");
    expect(list(view).find(([title]) => title?.startsWith("Makes"))).toContain("Scav backpack");
  });

  it("names a part without a price", () => {
    const { [itemId("Power supply unit")]: _, ...items } = PRICES.items;
    expect(row("Capacitors", see({ prices: { ...PRICES, items } }))).toBe(
      "Workbench. No price for Power supply unit | 2 h 4 min | ",
    );
  });
});

describe("a craft's details", () => {
  const sum = (name: string, view = see()) =>
    craftDetails(view, craft(name)).sum.map(({ text, amount }) => `${text} ${amount}`.trim());

  it("add up to the design's", () => {
    expect(craftDetails(see(), craft("Bundle of wires"))).toMatchObject({
      name: "Bundle of wires ×8",
      about: "Workbench level 1, 1 h 58 min",
      locked: "",
      wanted: "",
      parts: [{ name: "Power cord ×2", note: "Flea, ₽45,000 each", cost: "₽90,000" }],
      few: "",
    });
    expect(sum("Bundle of wires")).toEqual([
      "Parts −₽90,000",
      "Sells on the flea ₽280,000",
      "Flea fee −₽35,822",
      "Profit ₽154,178",
      "Per hour ₽78,175",
    ]);
  });

  it("say what is handed back, and who wants the product", () => {
    const details = craftDetails(see(), craft("Capacitors"));
    expect(details.parts[1]).toMatchObject({ note: "You get it back", cost: "" });
    expect(details.wanted).toBe("You still need 5 for Illumination 3.");
  });

  it("warn of few listings, and name the trader who buys", () => {
    const akm = "Kalashnikov AKM 7.62x39 assault rifle";
    expect(craftDetails(see(), craft(akm)).few).toBe(
      "Only 3 offers on the flea when this was checked, so the price may not hold.",
    );
    const shut = see({ gate: { ...DESIGN_GATE, flea: false } });
    expect(sum(akm, shut)[0]).toBe("You can’t buy all the parts, so there’s no profit to show");
    expect(craftDetails(shut, craft(akm)).few).toBe("");
  });

  it("say why there is no profit, and what it waits for", () => {
    expect(sum("Bundle of wires", see({ prices: null }))).toEqual([
      "No prices right now, so there’s no profit to show",
    ]);
    const { [itemId("Power cord")]: _, ...items } = PRICES.items;
    expect(sum("Bundle of wires", see({ prices: { ...PRICES, items } }))).toEqual([
      "No price for Power cord, so there’s no profit to show",
    ]);
    const pass = craft("Station 14-4 KORD Arshavin K. pass (Restored)");
    expect(craftDetails(see({ gate: null }), pass)).toMatchObject({
      locked: "Needs a quest item.",
      sum: [{ text: "It can’t be sold" }],
    });
    const locked = (name: string) => craftDetails(see(), craft(name)).locked;
    expect(locked("Car battery")).toBe("Finish the quest “Car Repair” first.");
    expect(locked("LEDX Skin Transilluminator")).toBe("Your Medstation is level 2.");
    expect(locked("Bottle of Fierce Hatchling moonshine")).toBe(
      "Your Booze Generator is not built.",
    );
  });

  it("counts a station's crafts only at the level that opens them", () => {
    const view = see({ log: logOf({ ...DESIGN_LEVELS, workbench: 1 }) });
    expect(craftState(view, craft("Electric motor"))).toBe("level");
    expect(upgrade("Workbench 2").level).toBe(craft("Electric motor").level);
  });
});
