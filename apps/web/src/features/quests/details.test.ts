import { beforeAll, describe, expect, it } from "vitest";
import type { Quest, QuestProgress } from "@tarkov/data";
import { profileAt } from "../../test/ammo.js";
import { capturedQuestData } from "../../test/captured-data.js";
import { questBook, type QuestBook } from "./book.js";
import { questDetails } from "./details.js";
import { afterDone, at, makeQuest, makeStep } from "./testing.js";
import { questView } from "./view.js";

let real: QuestBook;
beforeAll(async () => {
  real = questBook(await capturedQuestData());
});

const details = (
  quest: Quest,
  over: Partial<QuestProgress> = {},
  others: Quest[] = [],
  map: string | null = null,
) => questDetails(questView(at([...others, quest], over, profileAt(1))), quest, map);

describe("heading and buttons", () => {
  const quest = makeQuest("q", { kappa: true, steps: [makeStep("s")] });

  it("follow where the quest stands", () => {
    expect(details(quest)).toMatchObject({
      state: "open",
      about: "Prapor, needed for Kappa",
      main: { label: "Add to your quests", act: "add", isPrimary: true },
      other: { label: "Already done", act: "finish" },
    });
    expect(details(quest, { active: ["q"] })).toMatchObject({
      main: { label: "Mark done", act: "finish", isPrimary: false },
      other: { label: "Remove", act: "drop" },
    });
    expect(details(quest, { active: ["q"], progress: { s: 1 } }).main.isPrimary).toBe(true);
    expect(details(quest, { done: ["q"] })).toMatchObject({
      about: "Prapor, done, needed for Kappa",
      main: { label: "Put back in your quests", act: "add" },
      other: null,
    });
    expect(details(quest, { failed: ["q"] })).toMatchObject({
      about: "Prapor, failed, needed for Kappa",
      main: { act: "add" },
      other: { act: "finish" },
    });
  });

  it("say which side it is for until one is chosen", () => {
    const bear = makeQuest("q", { faction: "BEAR" });
    expect(details(bear).about).toBe("Prapor, BEAR only");
    expect(details(bear, { faction: "BEAR" }).about).toBe("Prapor");
  });
});

describe("what it needs", () => {
  const others = [makeQuest("a"), makeQuest("b"), makeQuest("c"), makeQuest("d"), makeQuest("e")];

  it("lists what is missing, then what can't be checked, with links to quests", () => {
    const quest = makeQuest("q", { level: 9, after: afterDone("a"), hidden: "dialogue" });
    expect(details(quest, {}, others).needs).toEqual([
      { text: "Level 9", isMissing: true, quest: null, from: [] },
      { text: "“A”", isMissing: true, quest: others[0], from: [] },
      { text: "Talk to Prapor", isMissing: false, quest: null, from: [] },
    ]);
  });

  it("lists the quests a number is asked of, and which are done", () => {
    const pools = [{ atLeast: 2, quests: others.map((quest) => quest.slug) }];
    const [need] = details(makeQuest("q", { pools }), { done: ["b"] }, others).needs;
    expect(need?.text).toBe("Finish 1 more of Prapor’s quests");
    expect(need?.from.map(({ quest, isDone }) => [quest.slug, isDone])).toEqual([
      ["a", false],
      ["b", true],
      ["c", false],
      ["d", false],
      ["e", false],
    ]);
  });

  it("is left out of quests that are the player's, done or failed", () => {
    const quest = makeQuest("q", { level: 9 });
    for (const over of [{ active: ["q"] }, { done: ["q"] }, { failed: ["q"] }]) {
      expect(details(quest, over).needs).toEqual([]);
    }
  });
});

describe("steps", () => {
  const steps = [
    makeStep("one", { maps: ["customs"], items: ["marker"], kind: "mark" }),
    makeStep("many", { count: 5, maps: ["woods"] }),
    makeStep("gun", { kind: "buildWeapon", where: "noRaid" }),
  ];
  const quest = makeQuest("q", { steps });

  it("are boxes and counters on the player's own quest", () => {
    const shown = details(quest, { active: ["q"], progress: { many: 2 } }, [], "customs").steps;
    expect(shown).toMatchObject([
      { control: "box", item: "marker", isElsewhere: false, isDone: false },
      { control: "counter", count: 2, countText: "2/5", isElsewhere: true },
      { control: "box", isBuild: true, isElsewhere: false },
    ]);
    expect(shown[1]?.step).toBe(steps[1]);
  });

  it("write large sums with separators", () => {
    const sum = makeQuest("q", { steps: [makeStep("s", { count: 1000000 })] });
    expect(details(sum).steps[0]?.countText).toBe("×1,000,000");
    const paid = details(sum, { active: ["q"], progress: { s: 400000 } });
    expect(paid.steps[0]?.countText).toBe("400,000/1,000,000");
  });

  it("are only text on any other quest", () => {
    expect(details(quest, {}, [], "customs").steps).toMatchObject([
      { control: "none", countText: "", isElsewhere: false },
      { control: "none", countText: "×5" },
      { control: "none" },
    ]);
  });
});

describe("the rest", () => {
  it("says what fails it, leaving the other side's quests out", () => {
    const rivals = [makeQuest("a"), makeQuest("b"), makeQuest("c", { faction: "BEAR" })];
    const quest = makeQuest("q", { failsWith: ["a", "b", "c", "gone"] });
    expect(details(quest, { faction: "USEC" }, rivals).fails).toBe(
      "Fails if you finish “A” or “B”.",
    );
    expect(details(makeQuest("q", { failsIf: "use medicine" })).fails).toBe(
      "Fails if you use medicine.",
    );
    expect(details(makeQuest("q", { failsIf: "" })).fails).toBe(
      "This quest can fail. Check the wiki.",
    );
    expect(details(makeQuest("q")).fails).toBe("");
    const sided = makeQuest("q", { failsWith: ["c"] });
    expect(details(sided, { faction: "USEC" }, rivals).fails).toBe("");
  });

  it("lists rewards, what it opens and what it leads to", () => {
    const quest = makeQuest("q", {
      wiki: "https://example.com/Q",
      given: [{ item: "marker", count: 3 }],
      rewards: {
        experience: 12500,
        standing: [
          { trader: "prapor", value: 0.05 },
          { trader: "skier", value: -0.15 },
        ],
        money: [
          { currency: "RUB", amount: 30000 },
          { currency: "USD", amount: 500 },
          { currency: "EUR", amount: 20 },
        ],
        items: [{ item: "gas", count: 1 }],
        other: ["Search skill +1"],
      },
      unlocks: [
        { item: "wire", trader: "skier", level: 3 },
        { item: "gas", station: "Workbench", level: 2 },
      ],
    });
    const next = makeQuest("next", { after: afterDone("q") });
    const sided = makeQuest("bear", { after: afterDone("q"), faction: "BEAR" });
    expect(details(quest, { faction: "USEC" }, [next, sided])).toMatchObject({
      given: [{ item: "marker", name: "The marker", text: "×3" }],
      rewards:
        "12,500 XP, Prapor reputation +0.05, Skier reputation −0.15, ₽30,000, $500, €20, Search skill +1",
      rewardItems: [{ item: "gas", name: "The gas", text: "" }],
      unlocks: [
        { item: "wire", name: "The wire", text: "Skier LL3" },
        { item: "gas", name: "The gas", text: "Workbench level 2" },
      ],
      leadsTo: [next],
      wiki: "https://example.com/Q",
    });
  });

  it("has words for every captured quest, on any list", () => {
    for (const quest of real.data.quests) {
      for (const over of [{}, { active: [quest.slug] }, { done: [quest.slug] }]) {
        const {
          needs: _,
          leadsTo: __,
          steps,
          ...text
        } = questDetails(questView(at(real, over, profileAt(1))), quest, "customs");
        const words = JSON.stringify([text, steps.map(({ title, notes }) => [title, notes])]);
        expect(words).not.toMatch(/undefined|NaN| Default"/);
        expect(words.replaceAll(/"(item|wiki|slug|id)":"[^"]*"/g, "")).not.toMatch(/[0-9a-f]{24}/);
      }
    }
  });
});
