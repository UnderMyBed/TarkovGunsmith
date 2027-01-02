import { describe, expect, it } from "vitest";
import { itemKey, type HideoutLog, type PriceGate } from "@tarkov/data";
import { profileAt } from "../../test/ammo.js";
import {
  counts,
  DATA,
  DESIGN_GATE,
  DESIGN_LEVELS,
  DESIGN_LOG,
  itemId,
  logOf,
} from "../hideout/testing.js";
import { makeData, makeQuest, makeStep, progressOf } from "../quests/testing.js";
import { homeHideout } from "./hideout-view.js";
import { hideoutSummary, shortTime } from "./hideout-summary.js";

const summaryOf = (log: HideoutLog = DESIGN_LOG, gate: PriceGate = DESIGN_GATE) =>
  hideoutSummary(homeHideout(DATA, log, gate, undefined, progressOf()));

const built = (except: HideoutLog["levels"] = {}): HideoutLog["levels"] => ({
  ...Object.fromEntries(
    DATA.stations
      .filter(({ slug }) => slug !== "christmas-tree")
      .map(({ slug, levels }) => [slug, levels.length]),
  ),
  ...except,
});

const told = (rows: readonly { name: string; text: string; aside: string }[]) =>
  rows.map(({ name, text, aside }) => [name, text, aside]);

describe("the hideout in short", () => {
  it("is the design's", () => {
    const { ready, crafts, missing, rest, note } = summaryOf();
    expect(told(ready)).toEqual([
      ["Rest Space 3", "You have everything for it", "2h"],
      ["Defective Wall 4", "You have everything for it", "3h"],
    ]);
    expect(told(crafts)).toEqual([
      ["Capacitors ×6", "For Illumination 3. Needs Power supply unit, Screwdriver", "2h 4m"],
      ["Light bulb ×4", "For Cultist Circle 1. You have the parts", "1h"],
      ["Electric motor", "For Vents 3. Needs Magnet, Electronic components", "1h 20m"],
    ]);
    expect(told(missing).slice(0, 2)).toEqual([
      ["Lavatory 3", "Corrugated hose\u00a0×8, Xenomorph sealing foam\u00a0×6", "2 of 4"],
      ["Illumination 3", "Capacitors\u00a0×5, Energy-saving lamp\u00a0×7", "1 of 3"],
    ]);
    expect(missing).toHaveLength(5);
    expect(rest).toBe("And 5 more you can work on. 14 wait for other stations.");
    expect(note).toBe("");
  });

  it("has a player with no level set check the traders", () => {
    const station = DATA.stations.find(({ slug }) => slug === "weapon-rack")!;
    const [first] = station.levels;
    const log = logOf(
      built({ "weapon-rack": 0 }),
      Object.fromEntries(
        first!.items.map(({ item, count, foundInRaid }) => [itemKey(item, foundInRaid), count]),
      ),
    );
    const { ready } = summaryOf(log, null);
    expect(ready.find(({ name }) => name.startsWith("Weapon Rack"))!.text).toMatch(
      /Check you have Mechanic LL2$/,
    );
  });

  it("names three missing items and counts the others", () => {
    const { missing } = summaryOf(logOf(DESIGN_LEVELS));
    const long = missing.filter(({ text }) => text.includes(" more"));
    expect(long.length).toBeGreaterThan(0);
    for (const { text } of long) expect(text).toMatch(/^[^,]+, [^,]+, .+ and \d+ more$/);
  });

  it("says you have a craft's parts only when its tools are there too", () => {
    const craftOf = (...more: string[]) =>
      summaryOf(logOf(DESIGN_LEVELS, counts(...more))).crafts.find(({ name }) =>
        name.startsWith("Capacitors"),
      )?.text;
    expect(craftOf("9 Power supply unit")).toBe("For Illumination 3. Needs Screwdriver");
    expect(craftOf("9 Power supply unit", "1 Screwdriver")).toBe(
      "For Illumination 3. You have the parts",
    );
  });

  it("offers a craft for a quest's item", () => {
    const step = makeStep("s", {
      kind: "handIn",
      items: [itemId("Bundle of wires")],
      foundInRaid: true,
      count: 2,
    });
    const quests = makeData(makeQuest("q", { name: "Wired", steps: [step] }));
    const log = logOf(DESIGN_LEVELS, counts("50 Capacitors*", "50 Light bulb*"));
    const view = homeHideout(DATA, log, DESIGN_GATE, quests, progressOf({ active: ["q"] }));
    expect(hideoutSummary(view).crafts.map(({ text }) => text)).toContainEqual(
      expect.stringMatching(/^For Wired\. /),
    );
  });

  it("says what is waited for when nothing can be worked on", () => {
    const waiting = summaryOf(logOf(built({ "gear-rack": 2 })), profileAt(1));
    expect(waiting).toMatchObject({ ready: [], missing: [], rest: "" });
    expect(waiting.note).toBe("Nothing to build right now. What’s left waits for Ragman LL4.");
  });

  it("says that traders hold upgrades up when they do", () => {
    expect(summaryOf(DESIGN_LOG, profileAt(1)).rest).toMatch(
      /^(?:And \d+ more you can work on\. )?\d+ wait for other stations or traders\.$/,
    );
    const one = summaryOf(logOf(built({ "gear-rack": 2, lavatory: 2 })), profileAt(1));
    expect(one.rest).toBe("1 waits for traders.");
  });

  it("says when everything is built, whatever the event's station is at", () => {
    expect(summaryOf(logOf(built()))).toEqual({
      ready: [],
      crafts: [],
      missing: [],
      rest: "",
      note: "Everything is built.",
    });
  });

  it("never claims that money or a skill is there", () => {
    const all = Object.fromEntries(
      DATA.stations.flatMap(({ levels }) =>
        levels.flatMap(({ items }) =>
          items.flatMap(({ item }) => [
            [item, 999],
            [itemKey(item, true), 999],
          ]),
        ),
      ),
    );
    for (const { slug, levels } of DATA.stations) {
      if (slug === "christmas-tree") continue;
      for (const [at, level] of levels.entries()) {
        const { ready } = summaryOf(logOf(built({ [slug]: at }), all), profileAt(4));
        const row = ready.find(({ name }) => name.endsWith(` ${at + 1}`));
        if (row === undefined) continue;
        const isSure = level.cash.length === 0 && level.skills.length === 0;
        if (!isSure) expect(row.text).not.toContain("everything");
        if (level.cash.length > 0) expect(row.text).toMatch(/costs [₽$€]/i);
      }
    }
  });
});

describe("a time in short", () => {
  it("is in the two biggest units", () => {
    expect([0, 20, 900, 3_600, 7_440, 90_000, 172_800].map(shortTime)).toEqual([
      "",
      "1m",
      "15m",
      "1h",
      "2h 4m",
      "1d 1h",
      "2d",
    ]);
  });
});
