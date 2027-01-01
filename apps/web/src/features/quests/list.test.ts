import { beforeAll, describe, expect, it } from "vitest";
import { profileAt } from "../../test/ammo.js";
import { capturedQuestData } from "../../test/captured-data.js";
import { questBook, type QuestBook } from "./book.js";
import {
  cutGroups,
  emptyText,
  questGroups,
  questTabs,
  questTraders,
  rowLimit,
  type QuestBoard,
  type QuestGroup,
} from "./list.js";
import { afterDone, at, makeQuest, makeStep } from "./testing.js";
import { questView } from "./view.js";

let real: QuestBook;
beforeAll(async () => {
  real = questBook(await capturedQuestData());
});

const board = (over: Partial<QuestBoard> = {}): QuestBoard => ({
  tab: "yours",
  query: "",
  trader: null,
  map: null,
  hold: null,
  ...over,
});
const shown = (groups: readonly QuestGroup[]) =>
  groups.map((g) => `${g.title} ${g.count}: ${g.quests.map((quest) => quest.slug).join(" ")}`);

const step = (slug: string, where: "anyRaid" | "noRaid" | "unlisted", ...maps: string[]) =>
  makeQuest(slug, { steps: [makeStep(slug, { maps, where: maps.length > 0 ? "map" : where })] });

describe("the player's quests", () => {
  const quests = [
    step("far", "anyRaid", "woods"),
    step("lost", "unlisted"),
    step("home", "noRaid"),
    step("any", "anyRaid"),
    step("here", "anyRaid", "customs"),
    makeQuest("ready"),
  ];
  const view = questView(at(quests, { active: quests.map((quest) => quest.slug) }));

  it("are grouped by where the player can work on them, from the chosen map", () => {
    const groups = questGroups(view, board({ map: "customs" }));
    expect(shown(groups)).toEqual([
      "Ready to hand in 1: ready",
      "On Customs 1: here",
      "On any map 1: any",
      "No raid needed 1: home",
      "Map not listed 1: lost",
      "On other maps 1: far",
    ]);
    expect(groups[4]?.note).toBe("The game data doesn’t say where these steps are.");
  });

  it("are one list with all maps shown, in the order they were added", () => {
    expect(shown(questGroups(view, board()))).toEqual([" 6: far lost home any here ready"]);
  });

  it("are left out group by group when there are none", () => {
    expect(shown(questGroups(questView(at(quests)), board({ map: "customs" })))).toEqual([]);
  });
});

describe("the other lists", () => {
  const quests = [
    makeQuest("open", { trader: "skier" }),
    makeQuest("ref", { trader: "ref" }),
    makeQuest("talk", { hidden: "dialogue" }),
    makeQuest("far", { after: afterDone("open", "ref") }),
    makeQuest("level-30", { level: 30 }),
    makeQuest("level-20", { level: 20 }),
    makeQuest("pool", { pools: [{ atLeast: 2, quests: ["open", "ref", "talk"] }] }),
    makeQuest("done"),
    makeQuest("failed"),
  ];
  const stored = { done: ["done", "gone"], failed: ["failed"] };
  const view = questView(at(quests, stored, profileAt(1)));

  it("tell open from might be open, those by trader", () => {
    const groups = questGroups(view, board({ tab: "canStart" }));
    expect(shown(groups)).toEqual(["Open to you 1: open", "Might be open 2: talk ref"]);
    expect(groups[1]?.note).toBe(
      "These need something this page can’t see. Check with the trader.",
    );
  });

  it("put the nearest locked quest first, by what is missing and then by level", () => {
    expect(shown(questGroups(view, board({ tab: "locked" })))).toEqual([
      " 4: level-20 level-30 far pool",
    ]);
  });

  it("name the finished ones only beside failed ones", () => {
    expect(shown(questGroups(view, board({ tab: "done" })))).toEqual([
      "Done 1: done",
      "Failed 1: failed",
    ]);
    const unfailed = questView(at(quests, { done: ["done"] }));
    expect(shown(questGroups(unfailed, board({ tab: "done" })))).toEqual([" 1: done"]);
  });

  it("are counted without the quests the data doesn't have, and whatever the filter", () => {
    expect(questTabs(view).map((tab) => `${tab.label} ${tab.count}`)).toEqual([
      "Your quests 0",
      "Could start 3",
      "Locked 4",
      "Done 2",
    ]);
  });

  it("keep to the chosen trader", () => {
    expect(shown(questGroups(view, board({ tab: "canStart", trader: "ref" })))).toEqual([
      "Might be open 1: ref",
    ]);
    expect(questTraders(view).map((trader) => trader.name)).toEqual(["Prapor", "Skier", "Ref"]);
  });
});

describe("searching", () => {
  const find = (query: string, over: Partial<QuestBoard> = {}) => {
    const input = at(real, { active: ["pharmacist"], done: ["debut"] }, profileAt(2));
    const groups = questGroups(questView(input), board({ query, ...over }));
    return groups.flatMap((group) => group.quests.map((quest) => quest.name));
  };

  it("finds quests by name, whatever the case, punctuation or apostrophe", () => {
    expect(find("chemical part 4")).toEqual(["Chemical - Part 4"]);
    expect(find("  PETS WON’T ")).toEqual(["Pets Won't Need It"]);
    expect(find("Pets Won't")).toEqual(["Pets Won't Need It"]);
  });

  it("finds a name typed without its spaces or hyphens", () => {
    expect(find("mp133")).toContain("Gunsmith - MP-133");
    expect(find("petswont")).toEqual(["Pets Won't Need It"]);
  });

  it("finds a name by some of its words, with the first letters of each", () => {
    expect(find("punisher 2")).toEqual(["The Punisher - Part 2"]);
    expect(find("chemical 4")).toEqual(["Chemical - Part 4"]);
    expect(find("tarkov shooter 3")).toEqual(["The Tarkov Shooter - Part 3"]);
    expect(find("shooter born heaven")).toEqual(["Shooter Born in Heaven"]);
    expect(find("4 chem")).toEqual(["Chemical - Part 4"]);
    expect(find("chemical 4 (.*")).toEqual(["Chemical - Part 4"]);
    expect(find("chemical 44")).toEqual([]);
  });

  it("finds nothing for one letter and signs, which would be nearly everything", () => {
    for (const query of ["c++", "a-", "(b)"]) expect(find(query)).toEqual([]);
    expect(find("c").length).toBeGreaterThan(20);
  });

  it("finds them by what a step says or takes", () => {
    expect(find("graphics card")).toEqual(
      expect.arrayContaining(["Farming", "Semiconductor Crisis"]),
    );
    expect(find("suitcase with the device")).toEqual(["Pharmacist"]);
  });

  it("finds a trader's quests by the whole name only", () => {
    const prapor = real.data.quests.filter((quest) => quest.trader === "prapor");
    expect(find("Prapor").length).toBeGreaterThanOrEqual(prapor.length);
    expect(find("prapo").length).toBeLessThan(prapor.length);
  });

  it("puts names first, then the player's own, and says how many", () => {
    const quests = [
      makeQuest("z", { steps: [makeStep("s", { text: "Find gas" })] }),
      makeQuest("gas-locked", { level: 50, name: "Gas locked" }),
      makeQuest("gas-open", { name: "Gas open" }),
      makeQuest("gas-yours", { name: "Gas yours" }),
    ];
    const view = questView(at(quests, { active: ["z", "gas-yours"] }, profileAt(1)));
    expect(shown(questGroups(view, board({ query: " gas ", tab: "done" })))).toEqual([
      "4 quests matching “gas” null: gas-yours gas-open gas-locked z",
    ]);
  });

  it("takes every character as text", () => {
    for (const query of [".*", "(", "[-", "\\", "|", "+"]) expect(find(query)).toEqual([]);
    expect(find("part 1 (")).toEqual(find("part 1"));
  });

  it("keeps to the chosen trader, and is off for blanks", () => {
    expect(find("part", { trader: "ref" })).not.toContain("Chemical - Part 4");
    expect(find("   ")).toEqual(["Pharmacist"]);
  });
});

describe("a long list", () => {
  const group = (title: string, count: number): QuestGroup => ({
    title,
    note: "",
    count,
    quests: Array.from({ length: count }, (_, i) => makeQuest(`${title}-${i}`)),
  });

  it("is cut across its groups, which still say how many they have", () => {
    const cut = cutGroups([group("a", 3), group("b", 30), group("c", 9)], 10);
    expect(cut.groups.map((g) => [g.title, g.count, g.quests.length])).toEqual([
      ["a", 3, 3],
      ["b", 30, 7],
    ]);
    expect(cut).toMatchObject({ total: 42, isCut: true });
    expect(cutGroups([group("a", 10)], 10)).toMatchObject({ total: 10, isCut: false });
    expect(cutGroups([group("a", 50)], null).groups[0]?.quests).toHaveLength(50);
  });

  it("is shorter for someone with no quests yet", () => {
    const none = questView(at([makeQuest("a")]));
    expect(rowLimit(none, board({ tab: "canStart" }))).toBe(10);
    expect(rowLimit(none, board({ tab: "canStart", query: "a" }))).toBe(40);
    expect(rowLimit(none, board({ tab: "locked" }))).toBe(40);
    const some = questView(at([makeQuest("a")], { active: ["a"] }));
    expect(rowLimit(some, board({ tab: "canStart" }))).toBe(40);
  });
});

it("says why a list is empty", () => {
  const view = questView(at([makeQuest("a")]));
  expect(emptyText(view, board({ query: "x", trader: "ref" }))).toBe(
    "No quests match. Try a quest name, a trader, or an item like Graphics card.",
  );
  expect(emptyText(view, board({ trader: "ref" }))).toBe("Nothing here from Ref.");
  expect(emptyText(view, board())).toBe(
    "No quests yet. Search for one you have in game and add it.",
  );
  expect(emptyText(view, board({ tab: "done" }))).toBe("Nothing here.");
});
