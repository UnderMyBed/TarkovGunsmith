import { beforeAll, describe, expect, it } from "vitest";
import type { Quest, QuestProgress, QuestStatus } from "@tarkov/data";
import { profileAt } from "../../test/ammo.js";
import { capturedQuestData } from "../../test/captured-data.js";
import { questBook, type QuestBook } from "./book.js";
import {
  addQuests,
  dropQuest,
  failExcluded,
  finishQuest,
  undoChange,
  type QuestChange,
} from "./changes.js";
import { setStepCount } from "./steps.js";
import { afterDone, at, makeQuest, makeStep, named, progressOf } from "./testing.js";
import { questView } from "./view.js";

let real: QuestBook;
beforeAll(async () => {
  real = questBook(await capturedQuestData());
});

const lists = ({ active, failed, done }: QuestProgress) => ({ active, failed, done });
const names = (quests: readonly Quest[]) => quests.map((quest) => quest.name);

const a = makeQuest("a");
const b = makeQuest("b", { after: afterDone("a") });
const c = makeQuest("c", { after: afterDone("b") });

describe("a log changed where quests exclude nothing", () => {
  const rival = makeQuest("r", { failsWith: ["a"] });

  it("has the active quest fail that a finished one excludes", () => {
    const { book, progress } = at([a, b, rival], { active: ["r", "b", "gone"], done: ["a"] });
    expect(lists(failExcluded(book, progress))).toEqual({
      active: ["b", "gone"],
      failed: ["r"],
      done: ["a"],
    });
  });

  it("is left as it is when there is none", () => {
    const { book, progress } = at([a, rival], { active: ["r"], failed: ["a"] });
    expect(failExcluded(book, progress)).toBe(progress);
  });

  it("isn't made by adding a quest: what would have failed it can't be done", () => {
    const where = at([a, b, rival], { done: ["a", "b"] });
    const change = addQuests(where, [rival]);
    expect(lists(change.progress)).toEqual({ active: ["r"], failed: [], done: ["b"] });
    expect(change.text).toBe(
      "Added “R”. Took “A” off your finished quests, because finishing it fails this one.",
    );
    expect(lists(undoChange(change.progress, change.undo))).toEqual(lists(where.progress));
  });
});

describe("adding a quest", () => {
  it("puts it last on the player's list, and says so", () => {
    const change = addQuests(at([a, b], { active: ["gone"] }), [a]);
    expect(change.progress.active).toEqual(["gone", "a"]);
    expect(change.text).toBe("Added “A”.");
  });

  it("marks the earlier quests it had to follow done, and takes them off the list", () => {
    const change = addQuests(at([a, b, c], { active: ["a"] }), [c]);
    expect(lists(change.progress)).toEqual({ active: ["c"], failed: [], done: ["b", "a"] });
    expect(change.text).toBe(
      "Added “C”. Marked 2 earlier quests done, because you had to finish them to get this one.",
    );
    expect(addQuests(at([a, b]), [b]).text).toContain("because you had to finish it to get");
  });

  it("marks an earlier quest done that was listed as failed", () => {
    const change = addQuests(at([a, b], { failed: ["a"] }), [b]);
    expect(lists(change.progress)).toEqual({ active: ["b"], failed: [], done: ["a"] });
  });

  it("marks nothing for a requirement another status also meets", () => {
    const either = makeQuest("q", { after: [{ quest: "a", statuses: ["complete", "active"] }] });
    expect(addQuests(at([a, either]), [either]).progress.done).toEqual([]);
  });

  it("takes back one that was done or failed", () => {
    expect(lists(addQuests(at([a], { done: ["a"] }), [a]).progress)).toEqual(
      lists(progressOf({ active: ["a"] })),
    );
    expect(lists(addQuests(at([a], { failed: ["a"] }), [a]).progress)).toEqual(
      lists(progressOf({ active: ["a"] })),
    );
  });

  it("says it is back, with what that changes, and nothing about what came before", () => {
    const pooled = makeQuest("q", { pools: [{ atLeast: 1, quests: ["a", "b"] }] });
    for (const from of [{ done: ["q"] }, { failed: ["q"] }]) {
      expect(addQuests(at([a, b, pooled], from), [pooled]).text).toBe(
        "Put “Q” back in your quests.",
      );
    }
    const rival = makeQuest("r", { failsWith: ["a"] });
    expect(addQuests(at([a, rival], { failed: ["r"], done: ["a"] }), [rival]).text).toBe(
      "Put “R” back in your quests. Took “A” off your finished quests, because finishing it fails this one.",
    );
  });

  it("leaves one already there where it is", () => {
    const where = at([a, b], { active: ["a", "b"], done: [] });
    expect(addQuests(where, [a]).progress.active).toEqual(["a", "b"]);
  });

  it("adds several at once, with one undo", () => {
    const where = at([a, b, makeQuest("d")]);
    const change = addQuests(where, [b, named(where.book, "D")]);
    expect(lists(change.progress)).toEqual({ active: ["b", "d"], failed: [], done: ["a"] });
    expect(change.text).toBe(
      "Added “B” and “D”. Marked 1 earlier quest done, because you had to finish it to get these.",
    );
    expect(lists(undoChange(change.progress, change.undo))).toEqual(lists(where.progress));
  });

  it("marks none of a pool, and says it can't tell which were done", () => {
    const pool = ["a", "b", "c", "d"].map((slug) => makeQuest(slug));
    const quest = makeQuest("q", { pools: [{ atLeast: 2, quests: pool.map((q) => q.slug) }] });
    const change = addQuests(at([...pool, quest]), [quest]);
    expect(lists(change.progress)).toEqual({ active: ["q"], failed: [], done: [] });
    expect(change.text).toBe(
      "Added “Q”. You also had to finish 2 more of Prapor’s quests first. This page can’t tell which you did, so none are marked.",
    );
    expect(addQuests(at([...pool, quest], { done: ["a", "b"] }), [quest]).text).toBe("Added “Q”.");
  });

  it("says so too when the pool belongs to an earlier quest", () => {
    const pooled = makeQuest("p", { pools: [{ atLeast: 1, quests: ["a"] }] });
    const quest = makeQuest("q", { after: afterDone("p") });
    expect(addQuests(at([a, pooled, quest]), [quest]).text).toMatch(
      /This page can’t tell every quest you did before, so mark the ones it missed\.$/,
    );
  });

  it("doesn't mark the other side's quest done", () => {
    const usec = makeQuest("a", { faction: "USEC" });
    expect(addQuests(at([usec, b], { faction: "BEAR" }), [b]).progress.done).toEqual([]);
  });

  it("says so instead when only one side had to, and the player has chosen none", () => {
    const usec = makeQuest("a", { faction: "USEC", after: afterDone("z") });
    const change = addQuests(at([makeQuest("z"), usec, b]), [b]);
    expect(change.progress.done).toEqual([]);
    expect(change.text).toBe("Added “B”. If you’re USEC, you also had to finish “A” first.");
    const usecOnly = { ...b, faction: "USEC" as const };
    expect(addQuests(at([makeQuest("z"), usec, usecOnly]), [usecOnly]).progress.done).toEqual([
      "a",
      "z",
    ]);
  });

  it("looks past a quest that only had to be started, and says it can't tell about that one", () => {
    const started = (...statuses: QuestStatus[]) =>
      makeQuest("q", { after: [{ quest: "b", statuses }] });
    const text = / This page can’t tell every quest you did before, so mark the ones it missed\.$/;
    for (const quest of [
      started("active"),
      started("active", "complete"),
      started("complete", "failed"),
    ]) {
      const change = addQuests(at([a, b, quest]), [quest]);
      expect(lists(change.progress)).toEqual({ active: ["q"], failed: [], done: ["a"] });
      expect(change.text).toMatch(text);
    }
    const known = addQuests(at([a, b, started("active")], { active: ["b"] }), [started("active")]);
    expect(lists(known.progress)).toEqual({ active: ["b", "q"], failed: [], done: ["a"] });
    expect(known.text).not.toMatch(text);
  });

  it("moves a quest that had to fail to the failed ones, and says so", () => {
    const quest = makeQuest("q", { after: [{ quest: "b", statuses: ["failed"] }] });
    for (const from of [{}, { active: ["b"] }, { done: ["b"] }]) {
      const where = at([a, b, quest], from);
      const change = addQuests(where, [quest]);
      expect(lists(change.progress)).toEqual({ active: ["q"], failed: ["b"], done: ["a"] });
      expect(change.text).toBe(
        "Added “Q”. Marked 1 earlier quest done, because you had to finish it to get this one. Marked “B” failed, because that had to happen first.",
      );
      expect(lists(undoChange(change.progress, change.undo))).toEqual(lists(where.progress));
    }
    const already = addQuests(at([a, b, quest], { failed: ["b"], done: ["a"] }), [quest]);
    expect(already.text).toBe("Added “Q”.");
  });

  it("marks the quest that opened its trader done", () => {
    const opener = makeQuest("opener", { opensTrader: "skier" });
    const quest = makeQuest("q", { trader: "skier" });
    expect(addQuests(at([opener, quest]), [quest]).progress.done).toEqual(["opener"]);
    const ref = named(real, "Provide Viewership");
    expect(addQuests(at(real), [ref]).progress.done).toContain("easy-money-part-1-pvp-zone");
  });

  it("names the one quest a pool can mean, and still leaves it to the player", () => {
    const pooled = (atLeast: number) =>
      makeQuest("q", { pools: [{ atLeast, quests: ["a", "d"] }] });
    const d = makeQuest("d");
    expect(addQuests(at([a, d, pooled(1)], { failed: ["a"] }), [pooled(1)]).text).toBe(
      "Added “Q”. You also had to finish “D” first. It isn’t marked, so mark it if you did.",
    );
    expect(addQuests(at([a, d, pooled(2)]), [pooled(2)]).text).toBe(
      "Added “Q”. You also had to finish “A” and “D” first. They aren’t marked, so mark them if you did.",
    );
  });

  it("never hangs on quests that wait for each other", () => {
    const x = makeQuest("x", { after: afterDone("y") });
    const y = makeQuest("y", { after: afterDone("x", "y") });
    expect(lists(addQuests(at([x, y]), [x]).progress)).toEqual({
      active: ["x"],
      failed: [],
      done: ["y"],
    });
  });
});

describe("finishing a quest", () => {
  it("moves it to done and says what that opened", () => {
    const change = finishQuest(at([a, b, c], { active: ["a"] }), a);
    expect(lists(change.progress)).toEqual({ active: [], failed: [], done: ["a"] });
    expect(change.text).toBe("“A” is done. It opened “B”.");
    expect(change.opened).toEqual([b]);
  });

  it("opens what was one short of a number of quests", () => {
    const pooled = makeQuest("p", { pools: [{ atLeast: 2, quests: ["a", "d", "e"] }] });
    const quests = [a, makeQuest("d"), makeQuest("e"), pooled];
    expect(finishQuest(at(quests), a).opened).toEqual([]);
    expect(finishQuest(at(quests, { done: ["d"] }), a).opened).toEqual([pooled]);
  });

  it("opens what waited for another to fail", () => {
    const rival = makeQuest("rival", { failsWith: ["a"] });
    const retry = makeQuest("retry", { after: [{ quest: "rival", statuses: ["failed"] }] });
    expect(finishQuest(at([a, rival, retry]), a).opened).toEqual([retry]);
  });

  it("doesn't say it opened what is still locked, only might be open, or is already on a list", () => {
    const needs = afterDone("a");
    const quests = [
      a,
      makeQuest("high", { after: needs, level: 10 }),
      makeQuest("talk", { after: needs, hidden: "dialogue" }),
      makeQuest("yours", { after: needs }),
    ];
    expect(finishQuest(at(quests, { active: ["yours"] }, profileAt(1)), a).text).toBe(
      "“A” is done.",
    );
  });

  it("fails the quests it excludes", () => {
    const x = makeQuest("x", { failsWith: ["a"] });
    const y = makeQuest("y", { failsWith: ["a"] });
    const change = finishQuest(at([a, x, y], { active: ["a", "x"] }), a);
    expect(lists(change.progress)).toEqual({ active: [], failed: ["x", "y"], done: ["a"] });
    expect(change.text).toBe("“A” is done. That fails “X” and “Y”.");
  });

  it("doesn't say so of one that had failed already", () => {
    const x = makeQuest("x", { failsWith: ["a"] });
    const change = finishQuest(at([a, x], { active: ["a"], failed: ["x"] }), a);
    expect(lists(change.progress)).toEqual({ active: [], failed: ["x"], done: ["a"] });
    expect(change.text).toBe("“A” is done.");
  });

  it("takes back a finished one only when each excludes the other", () => {
    const x = makeQuest("x", { failsWith: ["a"] });
    const one = finishQuest(at([a, x], { done: ["x"] }), a);
    expect(lists(one.progress)).toEqual({ active: [], failed: [], done: ["x", "a"] });
    expect(one.text).toBe("“A” is done.");
    const both = makeQuest("a", { failsWith: ["x"] });
    const two = finishQuest(at([both, x], { done: ["x"] }), both);
    expect(lists(two.progress)).toEqual({ active: [], failed: ["x"], done: ["a"] });
    expect(two.text).toBe("“A” is done. That fails “X”.");
  });

  it("doesn't say it opened what was open already", () => {
    const either = makeQuest("q", { after: [{ quest: "a", statuses: ["active", "complete"] }] });
    expect(finishQuest(at([a, either], { active: ["a"] }), a).opened).toEqual([]);
  });

  it("says nothing of the other side's quests, and still fails them", () => {
    const rival = makeQuest("rival", { failsWith: ["a"], faction: "USEC" });
    const next = makeQuest("next", { after: afterDone("a"), faction: "USEC" });
    const change = finishQuest(at([a, rival, next], { faction: "BEAR" }), a);
    expect(change).toMatchObject({ text: "“A” is done.", opened: [] });
    expect(change.progress.failed).toEqual(["rival"]);
  });

  it("keeps every quest it had to follow, even when one excludes another", () => {
    const x = makeQuest("x", { failsWith: ["a"] });
    const both = makeQuest("q", { after: afterDone("a", "x") });
    expect(finishQuest(at([a, x, both]), both).progress).toMatchObject({
      failed: [],
      done: ["a", "x", "q"],
    });
  });

  it("fails what the earlier quests it marks done exclude", () => {
    const x = makeQuest("x", { failsWith: ["a"] });
    const change = finishQuest(at([a, b, x], { active: ["b", "x"] }), b);
    expect(lists(change.progress)).toEqual({ active: [], failed: ["x"], done: ["a", "b"] });
    expect(change.text).toBe("“B” is done. 1 earlier quest marked done too. That fails “X”.");
  });

  it("holds for the three ways to end Chemical - Part 4", () => {
    const end = named(real, "Chemical - Part 4");
    const change = finishQuest(at(real, { active: [end.slug] }), end);
    expect(change.text).toMatch(/That fails “Out of Curiosity” and “Big Customer”\./);
    expect([...change.progress.failed].sort()).toEqual(["big-customer", "out-of-curiosity"]);
    const other = finishQuest(at(real, { done: [end.slug] }), named(real, "Big Customer"));
    expect(other.progress.failed).toContain(end.slug);
    expect(other.progress.done).not.toContain(end.slug);
    expect(other.opened.map((quest) => quest.name)).toContain("Loyalty Buyout");
  });

  it("says what each trader sells now, and at which level the rest is sold", () => {
    const quest = makeQuest("q", {
      unlocks: [
        { item: "gas", trader: "skier", level: 3 },
        { item: "marker", trader: "prapor", level: 1 },
        { item: "wire", trader: "prapor", level: 1 },
        { item: "key-a", station: "Workbench", level: 2 },
      ],
    });
    expect(finishQuest(at([quest], {}, profileAt(2)), quest).text).toBe(
      "“Q” is done. Prapor now sells marker and wire. Skier sells gas at LL3.",
    );
    expect(finishQuest(at([quest]), quest).text).toBe(
      "“Q” is done. Skier sells gas at LL3. Prapor sells marker and wire at LL1.",
    );
  });

  it("says when a quest marked done straight away took others the page can't name", () => {
    const quest = makeQuest("q", { pools: [{ atLeast: 1, quests: ["a", "b"] }] });
    expect(finishQuest(at([a, b, quest]), quest).text).toContain("You also had to finish 1 of");
    expect(finishQuest(at([a, b, quest], { active: ["q"] }), quest).text).toBe("“Q” is done.");
  });
});

describe("removing a quest", () => {
  it("takes it off every list and keeps its steps", () => {
    const progress = { s: 2 };
    const change = dropQuest(at([a], { active: ["a"], progress }), a);
    expect(change.progress).toEqual(progressOf({ progress }));
    expect(change.text).toBe("Took “A” off your list.");
  });
});

describe("undoing", () => {
  it("gives back the lists in their order, and keeps the steps ticked since", () => {
    const step = makeStep("s", { count: 3 });
    const where = at([a, b, c], { active: ["c", "a", "b"], done: ["gone"] });
    const change = finishQuest(where, a);
    const ticked = setStepCount(change.progress, step, 2);
    expect(undoChange(ticked, change.undo)).toEqual({ ...where.progress, progress: { s: 2 } });
  });

  it("leaves alone what changed elsewhere since", () => {
    const where = at([a, b, c], { active: ["a", "b"] });
    const change = finishQuest(where, a);
    const since = { ...change.progress, active: ["c"], done: ["a", "b"], faction: "BEAR" as const };
    expect(undoChange(since, change.undo)).toEqual({
      ...since,
      active: ["a", "c"],
      done: ["b"],
    });
  });
});

/** The same sequence for the same seed. */
function dice(seed: number): (sides: number) => number {
  let state = seed;
  return (sides) => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return Math.floor((state / 2147483648) * sides);
  };
}

it.each([1, 2, 3, 4, 5, 6])("keeps the lists sound through any run of changes, seed %i", (seed) => {
  const roll = dice(seed);
  const faction = ([null, "USEC", "BEAR"] as const)[seed % 3]!;
  const gate = seed % 2 === 0 ? null : profileAt(2);
  // Mostly the quests that exclude each other and their neighbours, where it can go wrong.
  const rivals = real.data.quests.filter((q) => q.failsWith.length > 0 || real.failing.has(q.slug));
  const start = ["gone", "a-loud-knock"];
  let progress = progressOf({ faction, active: start, progress: { gone: 1 } });
  const actions = [
    (quest: Quest) => addQuests({ book: real, progress, gate }, [quest]),
    (quest: Quest) => finishQuest({ book: real, progress, gate }, quest),
    (quest: Quest) => dropQuest({ book: real, progress, gate }, quest),
  ];
  for (let turn = 0; turn < 400; turn++) {
    const { quests } = questView({ book: real, progress, gate });
    const from = roll(2) === 0 ? rivals.filter((quest) => quests.includes(quest)) : quests;
    const quest = from[roll(from.length)]!;
    const act = roll(3);
    const before = progress;
    const change: QuestChange = actions[act]!(quest);
    const { active, failed, done } = change.progress;
    const all = [...active, ...failed, ...done];
    expect(new Set(all).size).toBe(all.length);
    if (act === 1) {
      const excluded = (real.failing.get(quest.slug) ?? []).map(({ slug }) => slug);
      expect(done).toContain(quest.slug);
      expect(active.filter((slug) => excluded.includes(slug))).toEqual([]);
      const mutual = excluded.filter((slug) => quest.failsWith.includes(slug));
      expect(done.filter((slug) => mutual.includes(slug))).toEqual([]);
      const spared = before.done.filter(
        (slug) => excluded.includes(slug) && !mutual.includes(slug),
      );
      expect(done).toEqual(expect.arrayContaining(spared));
    }
    expect(change.text).not.toMatch(/undefined|null|NaN/);
    expect(undoChange(change.progress, change.undo)).toEqual(before);
    expect(active).toContain("gone");
    if (roll(4) > 0) progress = change.progress;
  }
  expect(names(questView({ book: real, progress, gate }).yours)).not.toContain("gone");
});
