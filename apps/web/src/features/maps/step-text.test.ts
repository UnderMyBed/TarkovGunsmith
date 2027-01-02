import { describe, expect, it } from "vitest";
import type { MapSpot, QuestStep } from "@tarkov/data";
import { questBook } from "../quests/book.js";
import { makeData, makeQuest, makeStep } from "../quests/testing.js";
import { holdMap, mapPlan, planSteps } from "./places.js";
import { floorText, stepText } from "./step-text.js";
import { DRAWING, makeMap, placesOf, spot, viewOf } from "./testing.js";

/** What a step with these places says on Customs. */
function textOf(over: Partial<QuestStep>, spots: readonly MapSpot[], progress = {}) {
  const quest = makeQuest("a", { steps: [makeStep("x", { maps: ["customs"], ...over })] });
  const map = makeMap("customs");
  const fresh = viewOf([quest]);
  const view = viewOf([quest], { progress });
  const plan = mapPlan(view, placesOf({ x: spots }), map, holdMap(fresh, "customs"), new Set());
  return stepText(questBook(makeData(quest)), "customs", DRAWING, planSteps(plan)[0]!);
}

describe("stepText", () => {
  it("has the place's number, the keys and the floor", () => {
    expect(textOf({ keys: [["key-a"]] }, [spot(0.1, 0.1, 1)])).toMatchObject({
      badge: "1",
      choice: "",
      notes: "Needs The key-a. 2nd floor",
    });
  });

  it("says that any one of several places will do, unless all are asked for", () => {
    const spots = [spot(0.1, 0.1), spot(0.5, 0.1, 1)];
    expect(textOf({}, spots)).toMatchObject({
      badge: "1–2",
      choice: "Any one of these",
      notes: "",
    });
    expect(textOf({ count: 2 }, spots)).toMatchObject({ choice: "", notes: "0 of 2" });
    expect(textOf({ text: "Check all of them" }, spots).choice).toBe("");
  });

  it("has no floor for something to shoot", () => {
    expect(textOf({ kind: "shoot" }, [spot(0.1, 0.1, 1)]).notes).toBe("");
  });

  it("shows a tick once done", () => {
    expect(textOf({}, [spot(0.1, 0.1)], { x: 1 })).toMatchObject({
      badge: "✓",
      notes: "",
    });
  });
});

it("floorText names every floor but the ground", () => {
  expect([0, 1, 2].map((floor) => floorText(DRAWING, floor))).toEqual(["", "2nd floor", "Cellar"]);
  expect(floorText(null, 1)).toBe("");
});
