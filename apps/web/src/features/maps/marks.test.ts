import { describe, expect, it } from "vitest";
import { makeQuest, makeStep } from "../quests/testing.js";
import { bossRows } from "./bosses.js";
import { toFrame, type Camera, type View } from "./camera.js";
import { exitRows } from "./exits.js";
import { FIRST_CHOICES, type Layer } from "./kept.js";
import { coveredBoxes, layOutMarks, type PlacedMark } from "./mark-layout.js";
import { mapMarks, type Mark, type MapThings } from "./marks.js";
import { holdMap, mapPlan } from "./places.js";
import type { Selection } from "./selection.js";
import { DRAWING, makeBoss, makeExit, makeMap, placesOf, spot, viewOf } from "./testing.js";

const VIEW: View = { aspect: 2, width: 952, height: 540, isPhone: false };
const WHOLE: Camera = { zoom: 1, u: 0.5, v: 0.5 };

const MAP = makeMap(
  "customs",
  { stashes: [spot(0.9, 0.9)] },
  {
    exits: [
      makeExit("Gate", spot(0.1, 0.5)),
      makeExit("Lift", { ...spot(0.8, 0.5, 1), switches: [spot(0.7, 0.2)] }),
    ],
    bosses: ["Reshala", "Knight and the Goons", "Killa"].map((name, i) =>
      makeBoss(name, { places: [{ ...spot(0.5, 0.2 + i / 1000), name: "Dorms", chance: 20 }] }),
    ),
    locks: [{ key: "Room key", item: "key-a", spots: [spot(0.2, 0.2)] }],
  },
);
const QUEST = makeQuest("a", {
  steps: ["x", "y", "z"].map((id) => makeStep(id, { maps: ["customs"] })),
});
const view = viewOf([QUEST]);
const THINGS: MapThings = {
  drawing: DRAWING,
  plan: mapPlan(
    view,
    placesOf({ x: [spot(0.3, 0.7)], y: [spot(0.32, 0.7)], z: [spot(0.6, 0.7, 1)] }),
    MAP,
    holdMap(view, "customs"),
    new Set(),
  ),
  placeName: ({ steps }) => steps.join("; "),
  exits: exitRows(MAP, "pvp", "pmc"),
  transits: [
    { to: "woods", name: "The Woods", shortName: "Woods", need: "", spots: [spot(0.9, 0.2)] },
  ],
  bosses: bossRows(MAP, "pvp", false),
  locks: MAP.modes.pvp.locks,
  stashes: MAP.stashes,
  keyQuests: new Map([["key-a", "Quest A"]]),
};
function marks({
  camera = WHOLE,
  on = {},
  floor = 0,
  selection = null,
}: {
  camera?: Camera;
  on?: Partial<Record<Layer, boolean>>;
  floor?: number;
  selection?: Selection | null;
} = {}): Mark[] {
  const layers = { ...FIRST_CHOICES.layers, ...on };
  return mapMarks({ view: VIEW, camera, things: THINGS, layers, floor, selection });
}
const names = (all: readonly Mark[]) => all.map(({ name }) => name);
const OFF = { quests: false, exits: false, bosses: false };

describe("mapMarks", () => {
  it("draws the layers that are on", () => {
    expect(marks().map(({ kind }) => kind)).toEqual(
      expect.arrayContaining(["quest", "exit", "transit", "boss"]),
    );
    expect(marks({ on: OFF })).toEqual([]);
    expect(names(marks({ on: { ...OFF, locks: true, stashes: true } }))).toEqual([
      "Hidden stash",
      "Locked door, Room key",
    ]);
  });

  it.each<[Selection, string[]]>([
    [{ kind: "step", key: "a x" }, ["Place 1. a x"]],
    [{ kind: "place", number: 3 }, ["Place 3. a z"]],
    [{ kind: "exit", id: "Lift" }, ["Way out: Lift. Turn on its switch first", "Switch for Lift"]],
    [{ kind: "transit", to: "woods" }, ["To The Woods"]],
    [{ kind: "boss", name: "Killa", all: ["Killa"] }, ["Killa, 20%, Dorms"]],
    [{ kind: "lock", item: "key-a", at: 0 }, ["Locked door, Room key"]],
  ])("draws what is picked with every layer off: %j", (selection, expected) => {
    const all = marks({ on: OFF, selection });
    expect(names(all)).toEqual(expected);
    expect(all.every(({ isOn }) => isOn)).toBe(true);
  });

  it("draws places that meet as one, which comes apart when it is pressed", () => {
    const [both] = marks().filter(({ text }) => text === "1–2");
    expect(both).toMatchObject({ name: "Places 1, 2", press: { zoomTo: { u: 0.31, v: 0.7 } } });
    const near = marks({ camera: { zoom: 3, u: 0.3, v: 0.7 } });
    expect(near.filter(({ kind }) => kind === "quest").map(({ text }) => text)).toEqual([
      "1",
      "2",
      "3",
    ]);
  });

  it("shows a picked place apart from its neighbours' number first", () => {
    const on = marks({ selection: { kind: "place", number: 2 } }).find(({ isOn }) => isOn)!;
    expect(on).toMatchObject({ text: "1–2", spot: { u: 0.32 } });
  });

  it("names the bosses at one place, and goes on to the next with each press", () => {
    const at = (selection: Selection | null) =>
      marks({ selection }).find(({ kind }) => kind === "boss")!;
    const all = ["Reshala", "Knight and the Goons", "Killa"];
    expect(at(null)).toMatchObject({
      label: "Reshala and 2 more",
      press: { select: { name: "Reshala", all } },
    });
    expect(at({ kind: "boss", name: "Reshala", all })).toMatchObject({
      isOn: true,
      press: { select: { name: "Knight and the Goons" } },
    });
    expect(at({ kind: "boss", name: "Killa", all }).press).toMatchObject({
      select: { name: "Reshala" },
    });
  });

  it("dims what is on another floor than the one shown", () => {
    const dim = (floor: number) => names(marks({ floor }).filter(({ isDim }) => isDim));
    expect(dim(0)).toEqual([]);
    expect(dim(1)).toContain("Way out: Gate");
    expect(dim(1)).not.toContain("Place 3. a z");
  });

  it("marks the door of a key the player's quests need", () => {
    const [lock] = marks({ on: { locks: true } }).filter(({ kind }) => kind === "lock");
    expect(lock).toMatchObject({ isMarked: true, label: "" });
  });
});

const markAt = (key: string, x: number, y: number, over: Partial<Mark> = {}): Mark => ({
  ...marks().find(({ kind }) => kind === "exit")!,
  key,
  x,
  y,
  label: key,
  shortLabel: "",
  isOn: false,
  ...over,
});
const lay = (all: readonly Mark[], covered = coveredBoxes(VIEW, { floors: 4, card: 0 })) =>
  new Map(layOutMarks(VIEW, all, covered).map((mark) => [mark.key, mark]));

describe("layOutMarks", () => {
  it("moves the less important of two aside, with a line to the real spot", () => {
    const placed = lay([
      markAt("low", 400, 300, { rank: 3 }),
      markAt("high", 404, 300, { rank: 1 }),
    ]);
    expect(placed.get("high")).toMatchObject({ x: 404, y: 300, line: null });
    const low = placed.get("low")!;
    expect(Math.hypot(low.x - 400, low.y - 300)).toBeCloseTo(low.line!.length);
    expect(Math.hypot(low.x - 404, low.y - 300)).toBeGreaterThan(14);
  });

  it("never moves a numbered place", () => {
    const placed = lay([
      markAt("1", 400, 300, { kind: "quest", canMove: false, radius: 13 }),
      markAt("exit", 400, 300),
    ]);
    expect(placed.get("1")).toMatchObject({ x: 400, y: 300, line: null });
    expect(placed.get("exit")!.line).not.toBeNull();
  });

  const box = (mark: PlacedMark) => ({
    left: mark.x + mark.labelAt!.x,
    top: mark.y + mark.labelAt!.y,
    right: mark.x + mark.labelAt!.x + mark.label.length * 6.8 + 12,
    bottom: mark.y + mark.labelAt!.y + 20,
  });
  it("keeps labels off marks, each other, the controls and the frame's edge", () => {
    const covered = coveredBoxes(VIEW, { floors: 4, card: 100 });
    // A crowd, and some under the controls and at the edges.
    const all = Array.from({ length: 90 }, (_, i) =>
      markAt(`Way out ${i}`, (i * 97) % 950, (i * 61) % 540),
    );
    const placed = [...lay(all, covered).values()];
    const labelled = placed.filter(({ labelAt }) => labelAt !== null);
    expect(labelled.length).toBeGreaterThan(5);
    const meets = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) =>
      a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    for (const mark of labelled) {
      const own = box(mark);
      expect(covered.some((other) => meets(own, other))).toBe(false);
      for (const other of placed) {
        if (other === mark) continue;
        const { x, y, radius: r } = other;
        expect(meets(own, { left: x - r, top: y - r, right: x + r, bottom: y + r })).toBe(false);
        if (other.labelAt !== null) expect(meets(own, box(other))).toBe(false);
      }
      if (mark.isInView) {
        expect(own.left).toBeGreaterThanOrEqual(0);
        expect(own.right).toBeLessThanOrEqual(VIEW.width);
      }
    }
  });

  it("uses the short label where the long one has no room, and always names what is picked", () => {
    const around = [
      [-30, 0],
      [30, 0],
      [0, -25],
      [0, 25],
    ].map(([x, y], i) => markAt(`n${i}`, 400 + x!, 300 + y!, { label: "", canMove: false }));
    const long = { label: "A very long label", shortLabel: "" };
    expect(lay([...around, markAt("m", 400, 300, long)]).get("m")!.labelAt).toBeNull();
    expect(lay([...around, markAt("m", 400, 300, { ...long, isOn: true })]).get("m")).toMatchObject(
      {
        label: "A very long label",
      },
    );
    const edge = markAt("m", 860, 400, { label: "x".repeat(150), shortLabel: "Gate" });
    expect(lay([edge]).get("m")!.label).toBe("Gate");
  });

  it("lays out what is just outside the frame for a drag, but not what is far off", () => {
    const placed = lay([markAt("near", -200, 200), markAt("far", -2000, 200)]);
    expect(placed.get("near")!.isInView).toBe(false);
    expect(placed.has("far")).toBe(false);
  });

  it("is where the drawing is", () => {
    const gate = marks().find(({ key }) => key === "exit Gate")!;
    expect(gate).toMatchObject(toFrame(VIEW, WHOLE, { u: 0.1, v: 0.5 }));
  });
});
