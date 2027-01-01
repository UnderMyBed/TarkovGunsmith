import { beforeAll, describe, expect, it } from "vitest";
import type { PlayerProfile, Quest, QuestStatus } from "@tarkov/data";
import { profileAt } from "../../test/ammo.js";
import { capturedQuestData } from "../../test/captured-data.js";
import { questBook, type QuestBook } from "./book.js";
import { missing, questPlayer, unsure } from "./needs.js";
import { afterDone, at, makeQuest, named } from "./testing.js";
import { questView } from "./view.js";

let real: QuestBook;
beforeAll(async () => {
  real = questBook(await capturedQuestData());
});

const level = (n: number, profile = profileAt(1)): PlayerProfile => ({ ...profile, level: n });
const texts = (where: ReturnType<typeof at>, quest: Quest) =>
  missing(questPlayer(where), quest).map((need) => need.text);
const stateOf = (where: ReturnType<typeof at>, slug: string) => questView(where).states.get(slug);

describe("level and loyalty", () => {
  const quest = makeQuest("q", {
    level: 20,
    loyalty: [
      { trader: "prapor", level: 2 },
      { trader: "skier", level: 3 },
    ],
  });

  it("are checked against the profile's own level with each trader", () => {
    expect(texts(at([quest], {}, level(1)), quest)).toEqual([
      "level 20",
      "Prapor LL2",
      "Skier LL3",
    ]);
    expect(texts(at([quest], {}, level(20, profileAt(1, { skier: 3 }))), quest)).toEqual([
      "Prapor LL2",
    ]);
    expect(stateOf(at([quest], {}, level(20, profileAt(3))), "q")).toBe("open");
  });

  it("are open to everyone with no profile", () => {
    expect(stateOf(at([quest]), "q")).toBe("open");
  });

  it("are the same in basic and advanced mode", () => {
    const advanced = { ...level(1), mode: "advanced" as const };
    expect(texts(at([quest], {}, advanced), quest)).toHaveLength(3);
  });

  it("can't be checked with a trader the profile has no level for", () => {
    const ref = makeQuest("q", { loyalty: [{ trader: "ref", level: 2 }] });
    expect(texts(at([ref], {}, level(1)), ref)).toEqual([]);
    expect(unsure(questPlayer(at([ref], {}, level(1))), ref)).toEqual(["Ref LL2"]);
  });
});

describe("earlier quests", () => {
  const need = (...statuses: QuestStatus[]) =>
    makeQuest("q", { after: [{ quest: "a", statuses }] });
  const a = makeQuest("a");
  const says = (quest: Quest, over: Parameters<typeof at>[1]) => texts(at([a, quest], over), quest);

  it("must be in one of the statuses listed", () => {
    expect(says(need("complete"), {})).toEqual(["“A”"]);
    expect(says(need("complete"), { active: ["a"] })).toEqual(["“A”"]);
    expect(says(need("complete"), { done: ["a"] })).toEqual([]);
    expect(says(need("active"), {})).toEqual(["“A” started"]);
    expect(says(need("active", "complete"), { active: ["a"] })).toEqual([]);
    expect(says(need("active", "complete"), { done: ["a"] })).toEqual([]);
    expect(says(need("failed"), {})).toEqual(["“A” to fail"]);
    expect(says(need("failed"), { failed: ["a"] })).toEqual([]);
    expect(says(need("complete", "failed"), {})).toEqual(["“A” done or failed"]);
    expect(says(need("complete"), { failed: ["a"] })).toEqual(["“A”, which failed"]);
  });

  it("links to the quest it waits for", () => {
    const quest = need("complete");
    expect(missing(questPlayer(at([a, quest])), quest)[0]?.quest).toBe(a);
  });

  it("may have to be unfinished when only an active one counts", () => {
    const where = at([a, need("active")], { done: ["a"] });
    expect(stateOf(where, "q")).toBe("maybe");
    expect(unsure(questPlayer(where), need("active"))).toEqual([
      "“A” may have to be unfinished. Check whether Prapor still offers this.",
    ]);
  });

  it("of the other side can't be asked of the player", () => {
    const usec = makeQuest("a", { faction: "USEC" });
    const where = at([usec, need("complete")], { faction: "BEAR" });
    expect(texts(where, need("complete"))).toEqual([]);
    expect(unsure(questPlayer(where), need("complete"))).toEqual([
      "The game data only lists “A”, a USEC quest, before this one. Check whether Prapor offers it.",
    ]);
    expect(
      texts({ ...where, progress: { ...where.progress, faction: null } }, need("complete")),
    ).toEqual(["“A”"]);
  });

  it("the data doesn't have are left out", () => {
    const quest = makeQuest("q", { after: afterDone("gone") });
    expect(stateOf(at([quest]), "q")).toBe("open");
  });
});

describe("a trader another quest opens", () => {
  const opener = makeQuest("opener", { opensTrader: "skier" });
  const quest = makeQuest("q", { trader: "skier" });

  it("keeps his quests closed until it is done or his level shows he is open", () => {
    const where = at([opener, quest], {}, profileAt(1));
    expect(texts(where, quest)).toEqual(["“OPENER”"]);
    expect(texts(at([opener, quest]), quest)).toEqual(["“OPENER”"]);
    expect(stateOf(at([opener, quest], { done: ["opener"] }, profileAt(1)), "q")).toBe("open");
    expect(stateOf(at([opener, quest], {}, profileAt(1, { skier: 2 })), "q")).toBe("open");
    expect(stateOf(where, "opener")).toBe("open");
  });

  it("is known to be open once it is done, also when a profile has no level for him", () => {
    const ref = makeQuest("q", { trader: "ref" });
    const quests = [{ ...opener, opensTrader: "ref" }, ref];
    expect(stateOf(at(quests, {}, profileAt(4)), "q")).toBe("locked");
    expect(stateOf(at(quests, { done: ["opener"] }, profileAt(4)), "q")).toBe("open");
  });

  it("is asked for once when the quest names it too", () => {
    const named = { ...quest, after: afterDone("opener") };
    expect(texts(at([opener, named]), named)).toEqual(["“OPENER”"]);
  });
});

describe("pools", () => {
  const many = ["a", "b", "c", "d", "e"].map((slug) => makeQuest(slug));
  const pool = (atLeast: number, quests = many) =>
    makeQuest("q", { pools: [{ atLeast, quests: quests.map((quest) => quest.slug) }] });
  const label = (over: Parameters<typeof at>[1], quest: Quest, quests = many) =>
    missing(questPlayer(at([...quests, quest], over)), quest)[0]?.label;

  it("are exact: open at the number, locked one short of it", () => {
    const quest = pool(2);
    expect(stateOf(at([...many, quest], { done: ["a"] }), "q")).toBe("locked");
    expect(stateOf(at([...many, quest], { done: ["a", "c"] }), "q")).toBe("open");
    expect(stateOf(at([...many, quest], { done: ["a"], active: ["b"], failed: ["c"] }), "q")).toBe(
      "locked",
    );
  });

  it("count what is missing, by the trader they are all from", () => {
    expect(label({ done: ["a"] }, pool(3))).toBe("Finish 2 more of Prapor’s quests");
    const mixed = [...many.slice(1), makeQuest("a", { trader: "skier" })];
    expect(label({}, pool(3, mixed), mixed)).toBe("Finish 3 more of these quests");
  });

  it("name the quests when three or fewer are left to choose from", () => {
    expect(label({ done: ["a", "b"] }, pool(3))).toBe("Finish 1 of “C”, “D” or “E”");
    expect(label({ done: ["a", "b", "c"] }, pool(5))).toBe("Finish “D” and “E”");
  });

  it("don't offer a failed quest, or one of the other side, as a choice", () => {
    expect(label({ done: ["a"], failed: ["b"] }, pool(2))).toBe("Finish 1 of “C”, “D” or “E”");
    const sided = [makeQuest("x", { faction: "BEAR" }), ...many.slice(0, 2)];
    expect(label({ faction: "USEC" }, pool(1, sided), sided)).toBe("Finish 1 of “A” or “B”");
    expect(label({}, pool(1, sided), sided)).toBe("Finish 1 of “X”, “A” or “B”");
  });

  it("still say how many when too few are left to reach it", () => {
    expect(label({ failed: ["a", "b", "c", "d"] }, pool(2))).toBe(
      "Finish 2 more of Prapor’s quests",
    );
  });

  it("list every quest they count, for the details", () => {
    const quest = pool(2);
    const [need] = missing(questPlayer(at([...many, quest], { done: ["a"] })), quest);
    expect(need?.from).toEqual(many);
    expect(need?.short).toBe(1);
  });

  it("hold for a real quest: 3 of 9 for Chemical - Part 1", () => {
    const quest = named(real, "Chemical - Part 1");
    const { quests } = quest.pools[0]!;
    expect(quests).toHaveLength(9);
    const done = quests.slice(0, 2);
    expect(texts(at(real, { done }), quest)).toEqual(["1 more of Skier’s quests"]);
    expect(stateOf(at(real, { done: quests.slice(0, 3) }), quest.slug)).toBe("open");
  });
});

describe("what the page can't see", () => {
  const maybe = (over: Partial<Quest>) => {
    const quest = makeQuest("q", over);
    const where = at([quest], {}, level(79, profileAt(4)));
    expect(stateOf(where, "q")).toBe("maybe");
    return unsure(questPlayer(where), quest);
  };

  it("makes a quest one that might be open, and says what it is", () => {
    expect(maybe({ prestige: 2 })).toEqual(["Prestige 2"]);
    expect(maybe({ hidden: "dialogue" })).toEqual(["Talk to Prapor"]);
    expect(maybe({ hidden: "variable" })).toEqual([
      "Something the game doesn’t show. Check whether Prapor offers it.",
    ]);
    expect(maybe({ trader: "ref" })).toEqual(["Ref has to be open to you"]);
    expect(maybe({ trader: "lightkeeper", hidden: "dialogue" })).toEqual([
      "Lightkeeper has to be open to you",
      "Talk to Lightkeeper",
    ]);
  });

  it("words each way a reputation can be asked for", () => {
    const rep = (compare: ">=" | "<=" | "<" | ">", value: number) =>
      maybe({ trader: "fence", reputation: [{ trader: "fence", compare, value }] })[0];
    expect(rep(">=", 4)).toBe("Fence reputation 4 or higher");
    expect(rep("<=", -1)).toBe("Fence reputation −1 or lower");
    expect(rep("<", -1)).toBe("Fence reputation below −1");
    expect(rep(">", 0)).toBe("Fence reputation above 0");
  });

  it("is not that Fence trades with the player: he always does", () => {
    const where = at([makeQuest("q", { trader: "fence" })], {}, profileAt(1));
    expect(stateOf(where, "q")).toBe("open");
    expect(
      maybe({ trader: "fence", reputation: [{ trader: "fence", compare: ">=", value: 1 }] }),
    ).toEqual(["Fence reputation 1 or higher"]);
  });

  it("is not known without a profile either", () => {
    expect(stateOf(at([makeQuest("q", { trader: "ref" })]), "q")).toBe("maybe");
  });

  it("never hides something known to be missing", () => {
    const quest = makeQuest("q", { hidden: "dialogue", after: afterDone("a") });
    expect(stateOf(at([makeQuest("a"), quest]), "q")).toBe("locked");
  });
});
