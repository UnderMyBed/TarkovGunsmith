import { describe, expect, it } from "vitest";
import type { Quest, QuestProgress } from "@tarkov/data";
import { profileAt } from "../../test/ammo.js";
import type { QuestBoard } from "./list.js";
import { questRow } from "./row.js";
import { afterDone, at, makeQuest, makeStep } from "./testing.js";
import { questView } from "./view.js";

const board: QuestBoard = { tab: "yours", query: "", trader: null, map: null, hold: null };
const row = (
  quest: Quest,
  over: Partial<QuestProgress> = {},
  on: Partial<QuestBoard> = {},
  others: Quest[] = [],
) => questRow(questView(at([...others, quest], over, profileAt(1))), quest, { ...board, ...on });

const quest = makeQuest("q", {
  steps: [
    makeStep("w", { text: "Find the shed on Woods", maps: ["woods"] }),
    makeStep("c", { text: "Kill Scavs on Customs", maps: ["customs"], count: 5 }),
    makeStep("d", { text: "Look in the dorms on Customs", maps: ["customs"] }),
    makeStep("x", { text: "Look around", optional: true }),
  ],
});
const active = ["q"];

describe("one of the player's quests", () => {
  it("says what to do next on the chosen map, without naming it again", () => {
    expect(row(quest, { active, progress: { c: 2 } }, { map: "customs" })).toMatchObject({
      line: "Kill Scavs (2 of 5), and 1 more here",
      side: "0 of 3",
      maps: "",
      canAdd: false,
      isReady: false,
    });
  });

  it("says what comes next anywhere, and on which maps", () => {
    expect(row(quest, { active })).toMatchObject({
      line: "Find the shed on Woods, and 2 more",
      maps: "Woods, Customs",
    });
    expect(row(quest, { active }, { map: "factory" })).toMatchObject({ maps: "Woods, Customs" });
    const progress = { c: 5, d: 1 };
    expect(row(quest, { active, progress }, { map: "customs" })).toMatchObject({
      line: "Find the shed",
      maps: "Woods",
      side: "2 of 3",
    });
  });

  it("names a step on a map before one that can be done anywhere", () => {
    const mixed = makeQuest("q", {
      steps: [
        makeStep("no", { text: "Hand over", where: "noRaid" }),
        makeStep("any", { text: "Kill PMCs", where: "anyRaid" }),
      ],
    });
    expect(row(mixed, { active }, { map: "woods" }).line).toBe("Kill PMCs, and 1 more");
    const placed = { ...mixed, steps: [...mixed.steps, quest.steps[0]!] };
    expect(row(placed, { active }).line).toBe("Find the shed, and 2 more");
  });

  it("is ready when nothing is left", () => {
    const progress = { w: 1, c: 5, d: 1 };
    expect(row(quest, { active, progress }, { map: "customs" })).toMatchObject({
      line: "Ready to hand in",
      side: "3 of 3",
      isReady: true,
      maps: "",
    });
    expect(row(makeQuest("q"), { active })).toMatchObject({ line: "Ready to hand in", side: "" });
  });
});

describe("any other quest", () => {
  it("says what it starts with, can be added, and counts many maps", () => {
    expect(row(quest, {}, { tab: "canStart" })).toMatchObject({
      name: "Q",
      traderName: "Prapor",
      line: "Find the shed on Woods, and 3 more",
      maps: "Woods, Customs",
      side: "",
      canAdd: true,
      addLabel: "Add Q to your quests",
    });
    const three = makeQuest("q", {
      steps: [makeStep("s", { maps: ["woods", "customs", "factory"] })],
    });
    expect(row(three).maps).toBe("3 maps");
    expect(row(makeQuest("q")).line).toBe("");
  });

  it("says what a locked one needs", () => {
    const locked = makeQuest("q", {
      level: 9,
      loyalty: [{ trader: "skier", level: 2 }],
      after: afterDone("a", "b"),
    });
    expect(row(locked, {}, {}, [makeQuest("a"), makeQuest("b")])).toMatchObject({
      line: "Needs level 9, Skier LL2 and 2 more",
      isLocked: true,
      canAdd: true,
    });
  });

  it("can be added back when failed, but not when done", () => {
    expect(row(quest, { failed: ["q"] }).canAdd).toBe(true);
    expect(row(quest, { done: ["q"] }).canAdd).toBe(false);
  });

  it("says which side it is for until the player has chosen one", () => {
    const usec = { ...quest, faction: "USEC" as const };
    expect(row(usec).only).toBe("USEC only");
    expect(row(usec, { faction: "USEC" }).only).toBe("");
    expect(row(quest).only).toBe("");
  });
});

describe("in a search", () => {
  it("says where each quest stands instead of its maps", () => {
    const on = { query: "q" };
    expect(row(quest, {}, on)).toMatchObject({ side: "Open to you", maps: "" });
    expect(row(quest, { done: ["q"] }, on).side).toBe("Done");
    expect(row(quest, { failed: ["q"] }, on).side).toBe("Failed");
    expect(row({ ...quest, level: 5 }, {}, on).side).toBe("Locked");
    expect(row({ ...quest, hidden: "dialogue" }, {}, on).side).toBe("Might be open");
    expect(row(quest, { active }, { ...on, map: "customs" })).toMatchObject({
      side: "Yours",
      maps: "Woods, Customs",
    });
  });

  it("shows the step that was found, unless the name holds the search", () => {
    const named = { ...quest, name: "Dorms", level: 9 };
    expect(row({ ...quest, level: 9 }, {}, { query: "DORMS" })).toMatchObject({
      line: "Look in the dorms on Customs",
      isLocked: false,
    });
    expect(row(named, {}, { query: "dorms" }).line).toBe("Needs level 9");
  });
});
