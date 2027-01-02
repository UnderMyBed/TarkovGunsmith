import { describe, expect, it } from "vitest";
import { profileAt } from "../../test/ammo.js";
import { hideoutBook, upgradeName } from "./book.js";
import { itemDetails } from "./item-details.js";
import {
  counts,
  DATA,
  DESIGN_GATE,
  DESIGN_LEVELS,
  itemId,
  logOf,
  see,
  upgrade,
} from "./testing.js";
import { upgradeDetails } from "./upgrade-details.js";
import { scopeUpgrades } from "./upgrades.js";

const of = (name: string, view = see(), scope: Parameters<typeof upgradeDetails>[2] = "next") =>
  upgradeDetails(view, upgrade(name), scope);

describe("an upgrade's details", () => {
  it("are the design's for Rest Space 3", () => {
    const details = of("Rest Space 3");
    expect(details).toMatchObject({
      state: "ready",
      about: "Yours is level 2 of 3",
      aim: null,
      needs: [],
      cash: [],
      time: "Takes 2 hours to build.",
      givesTitle: "What level 3 gives you",
      gives: ["Health regeneration +10%", "+10 maximum energy", "1 more item slot"],
    });
    expect(details.items.map(({ name, note, held, count }) => [name, note, held, count])).toEqual([
      ["Power cord", "Flea ₽45,000", 6, 5],
      ["Capacitors", "Flea ₽21,000", 5, 5],
      ["Bundle of wires", "Flea ₽35,000", 13, 10],
      ["GreenBat lithium battery", "On the flea at level 35", 4, 4],
    ]);
    expect(details.items.every(({ isDone }) => isDone)).toBe(true);
    expect(details.helps.map(upgradeName)).toEqual(["Library 1"]);
  });

  it("name every need, and lead to the stations that are missing", () => {
    const needs = of("Heating 3", see({ gate: profileAt(1) })).needs;
    expect(needs.map(({ text, state }) => [text, state])).toEqual([
      ["Generator 2", "met"],
      ["Workbench 2", "met"],
      ["Ragman LL2", "missing"],
    ]);
    expect(of("Library 1").needs).toEqual([
      { text: "Rest Space 3", state: "missing", upgrade: upgrade("Rest Space 3") },
      { text: "Hideout Management skill level 5", state: "check", upgrade: null },
    ]);
    expect(of("Bitcoin Farm 2").needs[0]?.text).toBe("Bitcoin Farm 1");
  });

  it("offer the way there, or to stop", () => {
    const goal = upgrade("Bitcoin Farm 3");
    expect(of("Bitcoin Farm 3").aim).toBe("start");
    expect(of("Bitcoin Farm 3", see(), goal).aim).toBe("stop");
    expect(of("Christmas Tree 1", see({ log: logOf() })).aim).toBeNull();
  });

  it("ask for nothing once it is built", () => {
    expect(of("Vents 2")).toMatchObject({
      state: "done",
      aim: null,
      needs: [],
      items: [],
      time: "",
    });
  });

  it("price foreign money, when that is known", () => {
    const cash = (view = see()) => of("Air Filtering Unit 1", view).cash;
    expect(cash()).toMatchObject([
      { name: "Dollars", amount: "$25,000", note: "About ₽4,450,000" },
    ]);
    expect(cash(see({ prices: null }))[0]?.note).toBe("");
    expect(of("Workbench 3").cash).toMatchObject([{ amount: "₽395,000", note: "" }]);
  });

  it("say what a level is good for, whatever the data says of it", () => {
    expect(of("Vents 1").gives).toEqual(["Only what it lets you build next"]);
    expect(of("Christmas Tree 1").gives).toEqual(["The game data doesn’t say"]);
    expect(of("Scav Case 1").gives).toEqual(["Send Scavs out for loot"]);
    expect(of("Water Collector 2").gives.at(-1)).toBe("A craft for Emergency Water Ration");
    expect(of("Workbench 1").gives.at(-1)).toBe("7 crafts");
    expect(of("Defective Wall 1").givesTitle).toBe("What level 1 gives you");
    expect(of("Defective Wall 5").givesTitle).toBe("Until level 6 the wall costs you");
    expect(of("Defective Wall 2").givesTitle).toBe("Until level 6 the wall costs you");
    expect(of("Defective Wall 6").givesTitle).toBe("What level 6 gives you");
    expect(of("Vents 1", see({ log: logOf() })).time).toBe("Builds at once.");
  });

  it("read a station that is new", () => {
    const [vents] = DATA.stations.filter(({ slug }) => slug === "vents");
    const sauna = { ...vents!, slug: "sauna", name: "Sauna", levels: vents!.levels.slice(0, 1) };
    const book = hideoutBook({ ...DATA, stations: [...DATA.stations, sauna] });
    const details = upgradeDetails(see({ book }), upgrade("Sauna 1", book), "next");
    expect(details).toMatchObject({
      about: "Not built yet",
      gives: ["The game data doesn’t say"],
      helps: [],
    });
  });
});

describe("an item's details", () => {
  const item = (name: string, view = see(), within = true) =>
    itemDetails(view, itemId(name), within ? scopeUpgrades(view, "next") : null);

  it("are the design's for Car battery", () => {
    const details = item("Car battery");
    expect(details).toMatchObject({
      name: "Car battery",
      about: "Only found in raid counts",
      lines: [
        {
          key: `${itemId("Car battery")}:fir`,
          name: "Found in raid",
          note: "Crafted ones count, bought ones don’t",
          held: 1,
          count: 4,
        },
      ],
      more: "",
      upgrades: [{ upgrade: upgrade("Vents 3"), text: "×4 found in raid" }],
      crafts: [{ name: "Workbench 1", text: "Needs a quest" }],
    });
  });

  it("count the chosen upgrades first, and the rest on top", () => {
    expect(item("CPU fan", see(), false).lines).toHaveLength(2);
    const wires = item("Bundle of wires");
    expect(wires.about).toBe("Flea, ₽35,000 each");
    expect(wires.lines).toMatchObject([{ name: "You have", held: 13, count: 46 }]);
    expect(wires.more).toBe("53 more for upgrades after these.");
    expect(wires.upgrades[0]?.upgrade).toBe(upgrade("Vents 3"));
  });

  it("say when the flea opens, unless the player doesn't use it", () => {
    const ledx = "LEDX Skin Transilluminator";
    expect(item(ledx).about).toBe("On the flea from level 35, ₽530,000 each");
    expect(item(ledx, see({ prices: null })).about).toBe("On the flea from level 35");
    expect(item(ledx, see({ gate: { ...DESIGN_GATE, flea: false } })).about).toBe(
      "Find it or trade for it",
    );
    expect(item(ledx).crafts).toMatchObject([{ text: "Yours is level 2" }]);
    expect(item("Bottle of Fierce Hatchling moonshine").crafts[0]?.text).toBe("Yours isn’t built");
  });

  it("work for an item nothing needs, or only a quest does", () => {
    const view = see({ log: logOf(DESIGN_LEVELS, counts("2 Magnet")) });
    expect(item("Magnet", view)).toMatchObject({ lines: [], upgrades: [], more: "" });
    const quests = [{ slug: "q", name: "Q", count: 2 }];
    const questNeeds = new Map([["x", { item: "x", name: "Processor", count: 2, quests }]]);
    expect(itemDetails(see({ questNeeds }), "x")).toEqual({
      name: "Processor",
      about: "Only found in raid counts",
      lines: [],
      more: "",
      upgrades: [],
      quests,
      crafts: [],
      wiki: "",
    });
  });
});
