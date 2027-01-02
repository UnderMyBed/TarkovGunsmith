import { describe, expect, it } from "vitest";
import type { MapSpot, Quest } from "@tarkov/data";
import { makeQuest, makeStep } from "../quests/testing.js";
import {
  holdMap,
  mapPlan,
  numbersText,
  openPlaces,
  planSteps,
  questsByKey,
  syncHolds,
  type MapPlan,
} from "./places.js";
import { makeMap, placesOf, spot, viewOf } from "./testing.js";

const CUSTOMS = makeMap("customs");
const here = (id: string, optional = false) => makeStep(id, { maps: ["customs"], optional });
const quest = (slug: string, ...steps: ReturnType<typeof here>[]) => makeQuest(slug, { steps });

function planOf(
  quests: readonly Quest[],
  spots: Record<string, readonly MapSpot[]>,
  { unfolded = [] as string[], map = CUSTOMS } = {},
): MapPlan {
  const view = viewOf(quests);
  return mapPlan(view, placesOf(spots), map, holdMap(view, map.slug), new Set(unfolded));
}
/** "step 1,2" for every step listed under a quest. */
const listed = (plan: MapPlan) =>
  plan.quests.flatMap(({ steps }) =>
    steps.map(({ step, places }) => `${step.text} ${places.map((p) => p.number).join(",")}`),
  );

describe("the numbers of places", () => {
  it("run as the list does, and near steps on one floor share one", () => {
    const plan = planOf([quest("a", here("x"), here("y")), quest("b", here("z"), here("w"))], {
      x: [spot(0.1, 0.1)],
      y: [spot(0.5, 0.5), spot(0.6, 0.5)],
      // 10 m from x, and the same spot one floor up.
      z: [spot(0.11, 0.1)],
      w: [spot(0.1, 0.1, 1)],
    });
    expect(listed(plan)).toEqual(["x 1", "y 2,3", "z 1", "w 4"]);
    expect(plan.places.map(({ steps }) => steps)).toEqual([
      ["a x", "b z"],
      ["a y"],
      ["a y"],
      ["b w"],
    ]);
  });

  it("measures across and down in the same metres", () => {
    // 0.02 down a drawing half as high as it is wide is 10 m.
    const plan = planOf([quest("a", here("x"), here("y"))], {
      x: [spot(0.1, 0.1)],
      y: [spot(0.1, 0.12)],
    });
    expect(listed(plan)).toEqual(["x 1", "y 1"]);
  });

  const optional = ["o1", "o2", "o3"].map((id) => here(id, true));
  const spots = {
    x: [spot(0.1, 0.1)],
    o1: [spot(0.2, 0.1)],
    o2: [spot(0.3, 0.1)],
    o3: [spot(0.4, 0.1)],
    z: [spot(0.5, 0.1)],
  };
  const quests = [quest("a", here("x"), ...optional), quest("b", here("z"))];

  it("fold more than two optional steps away, and give them the last numbers", () => {
    const folded = planOf(quests, spots);
    expect(listed(folded)).toEqual(["x 1", "z 2"]);
    expect(folded.quests[0]).toMatchObject({ foldable: 3, isFolded: true });
    const open = planOf(quests, spots, { unfolded: ["a"] });
    expect(listed(open)).toEqual(["x 1", "o1 3", "o2 4", "o3 5", "z 2"]);
  });

  it("keep two optional steps in the list", () => {
    const plan = planOf([quest("a", here("x"), ...optional.slice(0, 2))], spots);
    expect(plan.quests[0]).toMatchObject({ foldable: 0, isFolded: false });
    expect(listed(plan)).toEqual(["x 1", "o1 2", "o2 3"]);
  });

  it("leave out an optional step where the quest leads anyway", () => {
    const plan = planOf([quest("a", here("o1", true), here("x"))], { x: spots.x, o1: spots.x });
    expect(listed(plan)).toEqual(["x 1"]);
  });

  it("keep an optional step that has no place, which leads nowhere else", () => {
    const plan = planOf([quest("a", here("x"), here("nowhere", true))], { x: spots.x });
    expect(plan.anywhere.map(({ step }) => step.text)).toEqual(["nowhere"]);
  });
});

describe("ticking", () => {
  const quests = [quest("a", here("x"), here("y")), quest("b", here("z"))];
  const spots = { x: [spot(0.1, 0.1)], y: [spot(0.3, 0.1)], z: [spot(0.5, 0.1)] };

  it("changes no number, and takes the place off the map", () => {
    const hold = holdMap(viewOf(quests), "customs");
    const after = viewOf(quests, { progress: { x: 1, z: 1 } });
    const plan = mapPlan(after, placesOf(spots), CUSTOMS, hold, new Set());
    expect(listed(plan)).toEqual(["x 1", "y 2", "z 3"]);
    expect(plan.quests.flatMap(({ steps }) => steps.map(({ isDone }) => isDone))).toEqual([
      true,
      false,
      true,
    ]);
    expect(openPlaces(plan).map(({ number }) => number)).toEqual([2]);
  });

  it("gives a step that was done before the visit no number, and its quest no line once all is", () => {
    const view = viewOf(quests, { progress: { x: 1, z: 1 } });
    const plan = mapPlan(view, placesOf(spots), CUSTOMS, holdMap(view, "customs"), new Set());
    expect(listed(plan)).toEqual(["x ", "y 1"]);
  });

  it("gives a step a number again that was done before the visit and then undone elsewhere", () => {
    const hold = holdMap(viewOf(quests, { progress: { x: 1 } }), "customs");
    const plan = mapPlan(viewOf(quests), placesOf(spots), CUSTOMS, hold, new Set());
    expect(listed(plan)).toEqual(["x 1", "y 2", "z 3"]);
  });
});

describe("syncHolds", () => {
  const both = (id: string) => makeStep(id, { maps: ["customs", "woods"] });
  const quests = [quest("a", both("x"), both("y"))];
  const done = viewOf(quests, { progress: { x: 1 } });
  const holds = syncHolds(syncHolds({}, done, "customs"), done, "woods");

  it("holds each map as it was come to, and changes nothing without need", () => {
    expect(Object.keys(holds)).toEqual(["customs", "woods"]);
    expect(syncHolds(holds, done, "woods")).toBe(holds);
  });

  it("forgets on every map that an undone step was done", () => {
    const after = syncHolds(holds, viewOf(quests), "woods");
    expect(Object.values(after).map((hold) => hold.done.size)).toEqual([0, 0]);
    // Done again during the visit, it keeps its number.
    expect(syncHolds(after, done, "customs")).toBe(after);
  });

  it("keeps a quest that was added elsewhere once its last step is ticked", () => {
    const added = [...quests, quest("b", here("z"))];
    const now = syncHolds(holds, viewOf(added, { progress: { x: 1 } }), "customs");
    const after = viewOf(added, { progress: { x: 1, z: 1 } });
    const plan = mapPlan(
      after,
      placesOf({ z: [spot(0.5, 0.1)] }),
      CUSTOMS,
      now.customs!,
      new Set(),
    );
    expect(plan.quests.map(({ quest: { slug } }) => slug)).toContain("b");
  });
});

it("questsByKey leaves out the doors of steps that are done", () => {
  const steps = ["x", "y"].map((id) => makeStep(id, { maps: ["customs"], keys: [[`key-${id}`]] }));
  const view = viewOf([quest("a", ...steps)], { progress: { x: 1 } });
  const plan = mapPlan(view, placesOf({}), CUSTOMS, holdMap(view, "customs"), new Set());
  expect([...questsByKey(planSteps(plan)).keys()]).toEqual(["key-y"]);
});

describe("steps without a place", () => {
  const quests = [quest("a", here("x"), here("nowhere"))];
  it("are listed apart", () => {
    const plan = planOf(quests, { x: [spot(0.1, 0.1)] });
    expect(listed(plan)).toEqual(["x 1"]);
    expect(plan.anywhere.map(({ step }) => step.text)).toEqual(["nowhere"]);
  });

  it("are every step of a map without a drawing, under their quests", () => {
    const plan = planOf(
      quests,
      { x: [spot(0, 0)] },
      { map: makeMap("customs", { drawing: null }) },
    );
    expect(listed(plan)).toEqual(["x ", "nowhere "]);
    expect(plan.anywhere).toEqual([]);
    expect(plan.places).toEqual([]);
  });
});

it.each([
  [[], ""],
  [[3], "3"],
  [[3, 4, 5], "3–5"],
  [[4, 6, 7], "4, 6, 7"],
  [[1, 3, 5, 7], "4 places"],
])("numbersText(%j)", (numbers, text) => {
  expect(numbersText(numbers)).toBe(text);
});
