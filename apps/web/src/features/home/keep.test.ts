import { beforeAll, describe, expect, it } from "vitest";
import type { HideoutData, QuestData, QuestProgress } from "@tarkov/data";
import { capturedHideoutData, capturedQuestData } from "../../test/captured-data.js";
import { DESIGN_QUEST_LOG } from "../../test/quest-player.js";
import {
  counts,
  DATA,
  DESIGN_GATE,
  DESIGN_LEVELS,
  DESIGN_LOG,
  itemId,
  logOf,
} from "../hideout/testing.js";
import { questBook } from "../quests/book.js";
import { makeData, makeQuest, makeStep, progressOf } from "../quests/testing.js";
import { questView } from "../quests/view.js";
import { homeHideout } from "./hideout-view.js";
import { keepNote, keepRows } from "./keep.js";

let quests: QuestData;
let captured: HideoutData;
beforeAll(async () => {
  [quests, captured] = await Promise.all([capturedQuestData(), capturedHideoutData()]);
});

const designProgress = (): QuestProgress => progressOf({ ...DESIGN_QUEST_LOG, done: [] });

const viewsOf = (data: QuestData, progress: QuestProgress, log = DESIGN_LOG) => ({
  quests: questView({ book: questBook(data), progress, gate: DESIGN_GATE }),
  hideout: homeHideout(DATA, log, DESIGN_GATE, data, progress),
});

/** A quest that wants some of one item handed in, found in raid. */
const wants = (slug: string, item: string, count: number) =>
  makeQuest(slug, {
    name: `Quest ${slug}`,
    steps: [makeStep(slug, { kind: "handIn", items: [item], foundInRaid: true, count })],
  });

describe("what to keep", () => {
  it("is the design player's quest items, then what their next upgrades need", () => {
    const { quests: view, hideout } = viewsOf(quests, designProgress());
    const rows = keepRows(view, hideout);
    expect(rows).toHaveLength(23);
    expect(rows.slice(0, 12).map(({ name, text, count }) => [name, text, count])).toEqual([
      ["Medicine items", "Pets Won't Need It", 5],
      ["Gear found in the rooms", "Reserve Expert", 3],
      ["Graphics card", "Semiconductor Crisis", 1],
      ["CPU fan", "Semiconductor Crisis", 5],
      ["VPX Flash Storage Module", "Special Equipment", 5],
      ["UHF RFID Reader", "Special Equipment", 5],
      ["Virtex programmable processor", "Special Equipment", 5],
      ["Military COFDM Wireless Signal Transmitter", "Special Equipment", 5],
      ["Military flash drive", "Special Equipment", 4],
      ["Capacitors", "Illumination 3. You can craft it", 5],
      ["Light bulb", "Cultist Circle 1. You can craft it", 3],
      ["Electric motor", "Vents 3. You can craft it", 2],
    ]);
    expect(new Set(rows.map(({ key }) => key)).size).toBe(rows.length);
  });

  it("opens the quest, or the upgrade when no quest needs it", () => {
    const { quests: view, hideout } = viewsOf(quests, designProgress());
    const rows = keepRows(view, hideout);
    expect(rows[0]).toMatchObject({ quest: "pets-wont-need-it", upgrade: null });
    expect(rows[9]).toMatchObject({ quest: null, upgrade: "illumination 3" });
  });

  it("adds a quest's count to an upgrade's for the same item, once", () => {
    const capacitors = itemId("Capacitors");
    const data = makeData(wants("a", capacitors, 4), wants("b", capacitors, 2));
    const { quests: view, hideout } = viewsOf(data, progressOf({ active: ["a", "b"] }));
    const rows = keepRows(view, hideout).filter(({ item }) => item === capacitors);
    // Illumination 3 still needs 5.
    expect(rows).toEqual([
      expect.objectContaining({
        count: 11,
        text: "Quest a and 2 more. You can craft it",
        quest: "a",
        upgrade: "illumination 3",
      }),
    ]);
  });

  it("doesn't put a choice of items together with one of them", () => {
    const step = makeStep("any", {
      kind: "handIn",
      text: "Hand over any electronics",
      items: [itemId("Capacitors"), itemId("CPU fan")],
      foundInRaid: true,
      count: 3,
    });
    const data = makeData(makeQuest("any", { steps: [step] }));
    const { quests: view, hideout } = viewsOf(data, progressOf({ active: ["any"] }));
    const [choice, ...others] = keepRows(view, hideout);
    expect(choice).toMatchObject({ count: 3, upgrade: null, text: "ANY" });
    expect(others.find(({ item }) => item === itemId("Capacitors"))).toMatchObject({ count: 5 });
  });

  it("works with only quests, or only a hideout", () => {
    const { quests: view, hideout } = viewsOf(quests, designProgress());
    const ofQuests = keepRows(view, null);
    const ofHideout = keepRows(null, hideout);
    expect(ofQuests).toHaveLength(9);
    expect(ofQuests.some(({ text }) => text.includes("craft"))).toBe(false);
    expect(ofHideout).toHaveLength(14);
    expect(keepRows(null, null)).toEqual([]);
  });

  it("leaves out what is handed in or put aside", () => {
    const capacitors = itemId("Capacitors");
    const data = makeData(wants("a", capacitors, 4));
    const progress = progressOf({ active: ["a"], progress: { a: 4 } });
    const log = logOf(DESIGN_LEVELS, counts("50 Capacitors*"));
    const { quests: view, hideout } = viewsOf(data, progress, log);
    expect(keepRows(view, hideout).some(({ item }) => item === capacitors)).toBe(false);
  });

  it("counts past a thousand", () => {
    const data = makeData(wants("a", itemId("Bolts"), 1_200));
    const { quests: view } = viewsOf(data, progressOf({ active: ["a"] }));
    expect(keepRows(view, null)[0]).toMatchObject({ count: 1_200 });
  });

  it("holds on today's captured hideout too", () => {
    const hideout = homeHideout(captured, DESIGN_LOG, DESIGN_GATE, quests, designProgress());
    for (const row of keepRows(null, hideout)) {
      expect(row.count).toBeGreaterThan(0);
      expect(hideout.book.upgrades.has(row.upgrade ?? "")).toBe(true);
    }
  });
});

describe("the line over them", () => {
  const row = { key: "", item: null, name: "", text: "", count: 1 };
  const quest = { ...row, quest: "a", upgrade: null };
  const upgrade = { ...row, quest: null, upgrade: "vents 3" };
  it("says whose they are", () => {
    const end = " Bought ones don’t count. Crafted ones do.";
    expect(keepNote([quest, upgrade])).toBe(`For your quests and next hideout upgrades.${end}`);
    expect(keepNote([quest])).toBe(`For your quests.${end}`);
    expect(keepNote([upgrade])).toBe(`For your next hideout upgrades.${end}`);
  });
});
