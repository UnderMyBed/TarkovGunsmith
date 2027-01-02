import { describe, expect, it } from "vitest";
import type { MapBoss } from "@tarkov/data";
import { bossCardText, bossRows, markedPlaces } from "./bosses.js";
import { makeBoss, makeMap, spot } from "./testing.js";

const at = (name: string | null, chance = 0) => ({ ...spot(0.5, 0.5), name, chance });
const rowOf = (over: Partial<MapBoss>, name = "Boss") =>
  bossRows(makeMap("a", {}, { bosses: [makeBoss(name, over)] }), "pvp", false)[0]!;

describe("a boss's line", () => {
  it.each<[string, Partial<MapBoss>, string, string]>([
    [
      "places",
      { chance: 60, places: [at("Dorms"), at("gas"), at("Dorms")] },
      "60%",
      "Dorms or gas",
    ],
    ["no place", {}, "50%", "Anywhere"],
    ["unnamed places", { places: [at(null), at(null)] }, "50%", "2 places"],
    [
      "one that is called",
      { chance: 0, called: [35, 45] },
      "35–45%",
      "Anywhere. Only if someone pulls a lever or switch",
    ],
    [
      "more that are called",
      { chance: 30, called: [40, 40] },
      "30%",
      "Anywhere. Each lever or switch someone pulls can bring more, 40% chance",
    ],
    [
      "one that comes later",
      { chance: 0, later: true },
      "",
      "Anywhere. Can turn up during the raid",
    ],
  ])("with %s", (_, over, chanceText, text) => {
    expect(rowOf(over)).toMatchObject({ chanceText, text });
  });

  it("has a short name for the map, and no place that is only its name again", () => {
    expect(rowOf({ places: [at("Cultist Priest")] }, "Cultist Priest")).toMatchObject({
      shortName: "Cultists",
      text: "One place",
    });
  });
});

it("lists the likeliest first and Santa last, and night's own at night", () => {
  const map = makeMap(
    "a",
    {},
    {
      bosses: [
        makeBoss("Santa Claus", { chance: 100 }),
        makeBoss("Low", { chance: 5 }),
        makeBoss("High", { chance: 70 }),
      ],
      nightBosses: [makeBoss("Owl")],
    },
  );
  const names = (isNight: boolean) => bossRows(map, "pvp", isNight).map(({ name }) => name);
  expect(names(false)).toEqual(["High", "Low", "Santa Claus"]);
  expect(names(true)).toEqual(["Owl"]);
});

it("bossCardText says what the percentage is of", () => {
  expect(bossCardText(rowOf({}))).toBe("50% to be in your raid. Anywhere.");
  expect(bossCardText(rowOf({ chance: 0, called: [35, 45] }))).toMatch(/^35–45% if called\. /);
  expect(bossCardText(rowOf({ chance: 0, later: true }))).toMatch(/^Anywhere\. /);
});

it("markedPlaces keeps every named place and a few of the unnamed", () => {
  const places = [...Array.from({ length: 9 }, () => at(null)), at("Dorms")];
  expect(markedPlaces(rowOf({ places }))).toHaveLength(5);
});
