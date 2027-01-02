import { describe, expect, it } from "vitest";
import type { MapExit } from "@tarkov/data";
import { drawnFloors, exitItems, exitRows, noExitsText, transitRows } from "./exits.js";
import { DRAWING, makeExit, makeMap, spot } from "./testing.js";

const rowOf = (name: string, over: Partial<MapExit>) =>
  exitRows(makeMap("a", {}, { exits: [makeExit(name, over)] }), "pvp", "pmc")[0]!;

describe("what a way out needs", () => {
  it.each<[string, Partial<MapExit>, string, string, string[]]>([
    ["Gate", {}, "", "", []],
    [
      "Dorms V-Ex",
      { cost: { item: "Roubles", count: 20000 } },
      "About 20,000 roubles each. Leaves once a raid",
      "20,000 roubles",
      ["About 20,000 roubles"],
    ],
    ["Gate", { cost: { item: "Gate key", count: 1 } }, "Needs Gate key", "key", ["Gate key"]],
    [
      "Boat",
      { cost: { item: "Note with a word", count: 1 } },
      "Needs Note with a word",
      "note",
      ["Note with a word"],
    ],
    ["Gate", { flare: true }, "Fire a green flare there", "flare", ["Green flare"]],
    ["Gate", { coop: true }, "A PMC and a player Scav leave together", "co-op", []],
    ["Gate", { switches: [spot(0, 0)] }, "Turn on its switch first", "switch", []],
    [
      "Gate",
      { switches: [spot(0, 0), spot(1, 1)] },
      "Pull the power lever, then press the button",
      "switch",
      [],
    ],
    [
      "Gate",
      {
        switches: [spot(0, 0)],
        cost: { item: "Gate key", count: 1 },
        note: { text: "Do it in order", tag: "order", bring: ["Fuse"], saysSwitch: true },
      },
      "Needs Gate key. Do it in order",
      "key, order",
      ["Gate key", "Fuse"],
    ],
  ])("%s %j", (name, over, need, tag, bring) => {
    expect(rowOf(name, over)).toMatchObject({ need, tag, bring });
  });

  it("names its switches in the order to use them", () => {
    const labels = (over: Partial<MapExit>) => rowOf("D-2", over).switches.map((s) => s.label);
    expect(labels({ switches: [spot(0, 0)] })).toEqual(["Switch for D-2"]);
    expect(labels({ switches: [spot(0, 0), spot(1, 1)] })).toEqual(["1. Power lever", "2. Button"]);
    const three = { switches: [spot(0, 0), spot(1, 1), spot(0, 1)] };
    expect(labels(three)).toEqual(["1. Switch", "2. Switch", "3. Switch"]);
    expect(rowOf("Lift", three).need).toBe("Use its 3 switches in order");
    const note = { text: "Do it", tag: "power", bring: [], saysSwitch: true };
    expect(labels({ switches: [spot(0, 0)], note })).toEqual(["Button, last"]);
    expect(labels({ switches: [spot(0, 0), spot(1, 1)], note })).toEqual([
      "1. Switch",
      "2. Switch",
    ]);
  });
});

describe("exitRows", () => {
  const map = makeMap(
    "a",
    {},
    {
      exits: [
        makeExit("Flare", { flare: true }),
        makeExit("Zed"),
        makeExit("Alley"),
        makeExit("Alley", { id: "again", u: 0.51 }),
        makeExit("Alley", { id: "far", u: 0.9 }),
        makeExit("Scav road", { side: "scav" }),
        makeExit("Both", { side: "shared" }),
      ],
    },
  );
  const names = (side: "pmc" | "scav") => exitRows(map, "pvp", side).map(({ name }) => name);

  it("has one side's, by name, the ones that need nothing first, and doubles once", () => {
    expect(names("pmc")).toEqual(["Alley", "Alley", "Both", "Zed", "Flare"]);
    expect(names("scav")).toEqual(["Both", "Scav road"]);
  });

  it("has every one where there is no drawing to say which are at one spot", () => {
    const exits = ["1", "2"].map((id) => makeExit("Alley", { id }));
    const bare = makeMap("a", { drawing: null }, { exits });
    expect(exitRows(bare, "pvp", "pmc")).toHaveLength(2);
  });

  it("goes by the mode", () => {
    expect(exitRows(map, "season", "pmc")).toEqual([]);
  });

  it("lists what to bring once, with every way out it opens", () => {
    const rows = ["A", "B"].map((name) => rowOf(name, { flare: true }));
    expect(exitItems(rows)).toEqual([{ name: "Green flare", exits: ["A", "B"] }]);
  });

  it("says why a side has none", () => {
    expect(noExitsText(map, "pvp")).toBe("Scavs can’t play A.");
    expect(noExitsText(map, "pve")).toMatch(/doesn’t list the ways out/);
  });
});

it("transitRows leaves a Scav only the ways it may take", () => {
  const map = makeMap("a", {
    transits: [
      { to: "b", spots: [], need: null, pmcOnly: false },
      { to: "c", spots: [], need: "Needs a pass", pmcOnly: true },
    ],
  });
  const nameOf = (slug: string) => ({ name: slug.toUpperCase(), shortName: slug });
  expect(transitRows(map, "pmc", nameOf).map(({ name, need }) => [name, need])).toEqual([
    ["B", ""],
    ["C", "Needs a pass"],
  ]);
  expect(transitRows(map, "scav", nameOf).map(({ to }) => to)).toEqual(["b"]);
});

it("drawnFloors has only the ones with a picture", () => {
  expect(drawnFloors(DRAWING).map(({ index, name }) => [index, name])).toEqual([
    [0, "Ground"],
    [1, "2nd Floor"],
  ]);
  expect(drawnFloors(null)).toEqual([]);
});
