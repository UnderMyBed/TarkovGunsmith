import { describe, expect, it } from "vitest";
import { accessText, chipOrder, firstMap, mapChoices, mapFacts, versionText } from "./picker.js";
import { makeMap } from "./testing.js";

const MAPS = [
  makeMap("customs"),
  makeMap("ground-zero"),
  makeMap("labyrinth", { drawing: null }),
  makeMap("streets-of-tarkov", { name: "Streets of Tarkov" }),
  makeMap("terminal", {}, { access: ["Keycard"] }),
];
const counts = (all: Record<string, number>) =>
  Object.entries(all).map(([slug, count]) => ({ slug, name: slug, shortName: slug, count }));

describe("which map to open and offer", () => {
  it("has the maps with quests as buttons, in the order given", () => {
    const quests = counts({ "streets-of-tarkov": 4, customs: 2, labyrinth: 1, elsewhere: 1 });
    const order = chipOrder(MAPS, quests);
    expect(order).toEqual(["streets-of-tarkov", "customs", "labyrinth"]);
    const { chips, others } = mapChoices(MAPS, quests, order);
    expect(chips.map(({ shortName, count }) => `${shortName} ${count}`)).toEqual([
      "Streets 4",
      "CUSTOMS 2",
      "LABYRINTH 1",
    ]);
    expect(others.map(({ slug }) => slug)).toEqual(["ground-zero", "terminal"]);
  });

  it("offers the drawn maps anyone can enter to a player without quests, Ground Zero first", () => {
    expect(chipOrder(MAPS, [])).toEqual(["ground-zero", "customs", "streets-of-tarkov"]);
  });

  it("opens the kept map, else the one with most quests, else Ground Zero", () => {
    const quests = counts({ customs: 2 });
    expect(firstMap(MAPS, quests, "terminal")).toBe("terminal");
    expect(firstMap(MAPS, quests, "gone")).toBe("customs");
    expect(firstMap(MAPS, quests, null)).toBe("customs");
    expect(firstMap(MAPS, [], null)).toBe("ground-zero");
  });
});

describe("what is said of a map", () => {
  it.each([
    ["9-12", "40 minutes, 9–12 players"],
    ["5-5", "40 minutes, 5 players"],
    ["5", "40 minutes, 5 players"],
    ["", "40 minutes"],
  ])("players %j", (players, text) => {
    expect(mapFacts(makeMap("a", { players }))).toBe(text);
  });

  it.each([
    [[], ""],
    [["Labrys access keycard"], "You need a Labrys access keycard to get in."],
    [["Access card", "Pass"], "You need an Access card or a Pass to get in."],
    [["A", "B", "C"], "You need an access pass to get in."],
  ])("access %j", (access, text) => {
    expect(accessText(access)).toBe(text);
  });

  it("says which Ground Zero it is, by the player's level", () => {
    expect(versionText("customs", 5)).toBe("");
    expect(versionText("ground-zero", 21)).toBe("This is the version for level 21 and up.");
    expect(versionText("ground-zero", 20)).toBe(
      "Below level 21 you play an easier version, with the same ways out. This shows the one for level 21 and up.",
    );
    expect(versionText("ground-zero", null)).toBe(
      "This is the version for level 21 and up. Below that you play an easier one with the same ways out.",
    );
  });
});
