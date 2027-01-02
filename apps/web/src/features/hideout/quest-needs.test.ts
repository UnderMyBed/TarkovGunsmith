import { expect, it } from "vitest";
import type { QuestStep } from "@tarkov/data";
import { makeData, makeQuest, makeStep, progressOf } from "../quests/testing.js";
import { questNeeds } from "./quest-needs.js";

const handIn = (id: string, over: Partial<QuestStep> = {}) =>
  makeStep(id, { kind: "handIn", foundInRaid: true, items: ["gas"], count: 3, ...over });

const data = makeData(
  makeQuest("first", { steps: [handIn("a"), handIn("b", { count: 2 })] }),
  makeQuest("second", { steps: [handIn("c")] }),
  makeQuest("others", {
    steps: [
      handIn("d", { foundInRaid: false }),
      handIn("e", { optional: true }),
      handIn("f", { items: ["gas", "wire"] }),
      handIn("g", { items: [] }),
      makeStep("h", { foundInRaid: true, items: ["gas"] }),
    ],
  }),
  makeQuest("bears", { faction: "BEAR", steps: [handIn("i")] }),
  makeQuest("gone", { steps: [handIn("j", { items: ["unnamed"] })] }),
);

it("adds up what active quests want, less what was handed in", () => {
  const progress = progressOf({ active: ["first", "second", "first"], progress: { a: 1 } });
  expect([...questNeeds(data, progress).values()]).toEqual([
    {
      item: "gas",
      name: "The gas",
      count: 7,
      quests: [
        { slug: "first", name: "FIRST", count: 4 },
        { slug: "second", name: "SECOND", count: 3 },
      ],
    },
  ]);
});

it("leaves out what isn't wanted any more, or not exactly that, found in raid", () => {
  const none = (over: Parameters<typeof progressOf>[0]) =>
    expect(questNeeds(data, progressOf(over)).size).toBe(0);
  none({ active: ["others", "unknown"] });
  none({ active: ["second"], progress: { c: 3 } });
  none({ active: ["second"], done: ["second"] });
  none({ active: ["second"], failed: ["second"] });
  none({ active: ["bears"], faction: "USEC" });
});

it("falls back to the id of an item without a name, and to nothing without quests", () => {
  expect(questNeeds(data, progressOf({ active: ["gone"] })).get("unnamed")?.name).toBe("unnamed");
  expect(questNeeds(undefined, progressOf({ active: ["first"] })).size).toBe(0);
});
