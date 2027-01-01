import { describe, expect, it } from "vitest";
import { gearLabel, pictureOf } from "./gear.js";
import { mapsInText } from "./maps.js";
import { distinctNames, failText } from "./wording.js";

const MAPS = ["Customs", "Shoreline", "Streets of Tarkov", "The Lab", "Woods"].map((name) => ({
  slug: name.toLowerCase().replaceAll(" ", "-"),
  name,
}));

describe("mapsInText", () => {
  it.each([
    [
      "Locate the passage leading to The Lab on Streets of Tarkov (In one raid)",
      "streets-of-tarkov",
    ],
    ["Locate the key at the smugglers' base on Shoreline", "shoreline"],
    ["Eliminate Scavs on Woods, Customs, or Shoreline", "customs,shoreline,woods"],
    ["Survive and extract from The Lab", "the-lab"],
    ["Hand over the Customs plan", ""],
    ["Eliminate PMC operatives on any location excluding raids on Customs", ""],
  ])("%s", (text, slugs) => {
    expect(mapsInText(text, MAPS).join()).toBe(slugs);
  });
});

describe("gearLabel", () => {
  it.each([
    ["Eliminate PMC operatives while using an M4A1 or AK-12 on Shoreline", "M4A1 or AK-12"],
    ["Eliminate Scavs with a suppressed bolt-action rifle", "suppressed bolt-action rifle"],
    ["Eliminate PMC operatives with a bolt-action rifle without dying", "bolt-action rifle"],
    ["Eliminate Scavs without wearing any body armor on Woods", "No body armor"],
    ["Eliminate PMC operatives on Customs", "Special gear, see the quest"],
  ])("%s", (text, label) => {
    expect(gearLabel(text)).toBe(label);
  });

  it("is pictured by the choice that shares most words with it, or the first", () => {
    const names: Record<string, string> = { a: "Mosin rifle", b: "AK-74 assault rifle" };
    const nameOf = (id: string) => names[id]!;
    expect(pictureOf("any assault rifle", ["a", "b"], nameOf)).toBe("b");
    expect(pictureOf("any rifle", ["a", "b"], nameOf)).toBe("a");
    expect(pictureOf("No armor", [], nameOf)).toBeNull();
  });
});

describe("failText", () => {
  const lost = ["ExpBonusKilled", "ExpBonusLeft", "ExpBonusMissingInAction"];
  const extract = { id: "x", type: "extract", count: 1, exitStatus: lost };
  it("says what loses the raid, how often, and nothing for what upstream doesn't explain", () => {
    expect(failText(extract)).toBe("die, go missing or leave the raid early");
    expect(failText({ ...extract, count: 2 })).toBe(
      "die, go missing or leave the raid early twice",
    );
    expect(failText({ ...extract, count: 3 })).toBe(
      "die, go missing or leave the raid early 3 times",
    );
    const any = [...lost, "ExpBonusSurvived", "ExpBonusRunner"];
    expect(failText({ ...extract, exitStatus: any })).toBe(
      "end the raid before every step is done",
    );
    expect(failText({ ...extract, exitStatus: ["ExpBonusKilled"] })).toBe("");
    expect(failText({ id: "x", type: "visit", count: 1 })).toBe("");
  });
});

describe("distinctNames", () => {
  const quest = { name: "Same", prestige: null, faction: null, level: 0, map: null, after: null };
  const named = (...quests: Partial<typeof quest | { prestige: number }>[]) => [
    ...distinctNames(
      quests.map(
        (q, index) => ({ ...quest, ...q, id: `${index}` }) as typeof quest & { id: string },
      ),
    ).values(),
  ];
  it("tells quests that share a name apart by the first thing that differs in all of them", () => {
    expect(named({})).toEqual(["Same"]);
    expect(named({ prestige: 1 }, {})).toEqual(["Same (prestige 1)", "Same (no prestige)"]);
    // Two without prestige, told apart by their level.
    const level = (value: number) => ({ level: value }) as never;
    expect(named({ prestige: 1 }, level(20), level(25))).toEqual([
      "Same (prestige 1)",
      "Same (no prestige, level 20)",
      "Same (no prestige, level 25)",
    ]);
    const bear = { faction: "BEAR" } as never;
    const usec = { faction: "USEC" } as never;
    expect(named(bear, usec)).toEqual(["Same (BEAR)", "Same (USEC)"]);
    const on = (map: string) => ({ map }) as never;
    expect(named(on("Customs"), on("Woods"))).toEqual(["Same (Customs)", "Same (Woods)"]);
    const after = (name: string) => ({ map: "Woods", after: name }) as never;
    expect(named(after("A"), after("B"))).toEqual(["Same (after A)", "Same (after B)"]);
    expect(named(on("Woods"), on("Woods"))).toEqual(["Same (version 1)", "Same (version 2)"]);
  });
});
