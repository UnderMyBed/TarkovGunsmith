import { describe, expect, it } from "vitest";
import { makeQuest, makeStep } from "../quests/testing.js";
import { bossCardText, bossRows } from "./bosses.js";
import { exitRows } from "./exits.js";
import { holdMap, mapPlan } from "./places.js";
import { cardContent, isSelected, selectionSpots, type Selection } from "./selection.js";
import { makeBoss, makeExit, makeMap, placesOf, spot, viewOf } from "./testing.js";

const MAP = makeMap(
  "customs",
  {},
  {
    exits: [
      makeExit("Gate"),
      makeExit("Lift", { ...spot(0.1, 0.1, 1), switches: [spot(0.2, 0.2), spot(0.3, 0.3)] }),
    ],
    bosses: [
      makeBoss("Killa", {
        places: [0.1, 0.2].map((u) => ({ ...spot(u, 0), name: "Mall", chance: 0 })),
      }),
    ],
  },
);
const view = viewOf([
  makeQuest("a", { steps: ["x", "y", "z"].map((id) => makeStep(id, { maps: ["customs"] })) }),
]);
const things = {
  plan: mapPlan(
    view,
    placesOf({
      x: [spot(0.5, 0.5)],
      y: [spot(0.5, 0.5), spot(0.9, 0.5)],
      z: [spot(0.9, 0.5, 1)],
    }),
    MAP,
    holdMap(view, "customs"),
    new Set(),
  ),
  placeName: () => "",
  exits: exitRows(MAP, "pvp", "pmc"),
  transits: [{ to: "woods", name: "Woods", shortName: "Woods", need: "", spots: [spot(0, 0)] }],
  bosses: bossRows(MAP, "pvp", false),
  locks: [{ key: "Room key", item: "k", spots: [spot(0.1, 0), spot(0.2, 0)] }],
  keyQuests: new Map([["k", "Quest A"]]),
};
const card = (selection: Selection) =>
  cardContent(selection, things, (floor) => (floor === 1 ? "2nd floor" : ""), bossCardText);

describe("the card", () => {
  it("has every step of a place, and one step from the list", () => {
    const keys = (selection: Selection) => card(selection)!.steps.map(({ key }) => key);
    expect(keys({ kind: "place", spots: ["a x 0"] })).toEqual(["a x", "a y"]);
    expect(keys({ kind: "place", spots: ["a y 1"] })).toEqual(["a y"]);
    expect(keys({ kind: "step", key: "a x" })).toEqual(["a x"]);
  });

  it("has the steps of places above each other, each with its own number and floor", () => {
    const { steps } = card({ kind: "place", spots: ["a y 1", "a z 0"] })!;
    expect(
      steps.map(({ key, places, floor }) => [key, places.map(({ number }) => number), floor]),
    ).toEqual([
      ["a y", [2], "Ground floor"],
      ["a z", [3], "2nd floor"],
    ]);
  });

  it.each<[Selection, string, string]>([
    [{ kind: "exit", id: "Gate" }, "Gate", "Nothing needed that we know of"],
    [
      { kind: "exit", id: "Lift" },
      "Lift",
      "Pull the power lever, then press the button. 2nd floor",
    ],
    [{ kind: "transit", to: "woods" }, "To Woods", "Keep playing there with what you carry"],
    [{ kind: "boss", name: "Killa", all: ["Killa"] }, "Killa", "50% to be in your raid. Mall."],
    [
      { kind: "lock", item: "k", at: 1 },
      "Room key",
      "Locked door, opens with this key. For Quest A",
    ],
  ])("of %j", (selection, title, text) => {
    expect(card(selection)).toEqual({ steps: [], lines: [{ title, text }] });
  });

  it("is gone with what it was about", () => {
    expect(card({ kind: "exit", id: "closed" })).toBeNull();
    expect(card({ kind: "place", spots: ["a x 9"] })).toBeNull();
    expect(card({ kind: "boss", name: "Nobody", all: ["Nobody"] })).toBeNull();
  });
});

it("selectionSpots has everywhere to look: an exit's switches, a boss's places, one door", () => {
  const count = (selection: Selection) => selectionSpots(selection, things).length;
  expect(count({ kind: "exit", id: "Lift" })).toBe(3);
  expect(count({ kind: "boss", name: "Killa", all: ["Killa"] })).toBe(2);
  expect(count({ kind: "step", key: "a y" })).toBe(2);
  expect(selectionSpots({ kind: "lock", item: "k", at: 1 }, things)).toEqual([spot(0.2, 0)]);
});

it("isSelected goes by what it is, not by how it was picked", () => {
  const boss = { kind: "boss", name: "Killa", all: ["Killa"] } as const;
  expect(isSelected({ ...boss, all: ["Killa", "Tagilla"] }, boss)).toBe(true);
  expect(isSelected({ kind: "step", key: "1" }, { kind: "exit", id: "1" })).toBe(false);
  expect(isSelected(null, boss)).toBe(false);
});
