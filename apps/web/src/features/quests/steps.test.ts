import { beforeAll, describe, expect, it } from "vitest";
import { capturedQuestData } from "../../test/captured-data.js";
import { questBook, type QuestBook } from "./book.js";
import { setStepCount, stepCount, stepLine, stepNotes, stepsLeft, stepTitle } from "./steps.js";
import { makeData, makeQuest, makeStep, named, progressOf } from "./testing.js";

let real: QuestBook;
beforeAll(async () => {
  real = questBook(await capturedQuestData());
});

const made = questBook(makeData());
const step = (quest: string, text: string) => {
  const found = named(real, quest).steps.find((s) => s.text.includes(text));
  if (found === undefined) throw new Error(`${quest} has no step with ${text}`);
  return found;
};

describe("counts", () => {
  const pair = makeStep("find", { ids: ["find", "give"], count: 3 });

  it("is kept under the last of a step's ids, and is never more than the step asks", () => {
    expect(setStepCount(progressOf(), pair, 2).progress).toEqual({ give: 2 });
    expect(setStepCount(progressOf(), pair, 9).progress).toEqual({ give: 3 });
    expect(stepCount(progressOf({ progress: { give: 40 } }), pair)).toBe(3);
  });

  it("leaves no entry for a step not started, and the other entries alone", () => {
    const progress = progressOf({ progress: { give: 1, gone: 4 } });
    expect(setStepCount(progress, pair, 0).progress).toEqual({ gone: 4 });
    expect(setStepCount(progress, pair, -1).progress).toEqual({ gone: 4 });
  });

  it("leaves optional steps out of what is left", () => {
    const quest = makeQuest("q", { steps: [pair, makeStep("extra", { optional: true })] });
    expect(stepsLeft(progressOf(), quest)).toEqual([pair]);
    expect(stepsLeft(progressOf({ progress: { give: 3 } }), quest)).toEqual([]);
  });
});

describe("text", () => {
  it("says find or hand in with the item's name, and how many", () => {
    const find = makeStep("s", { kind: "handIn", foundInRaid: true, items: ["gas"], count: 5 });
    expect(stepLine(made, find)).toBe("Find 5 The gas");
    expect(stepTitle(made, find)).toBe("The gas");
    expect(stepNotes(made, find)).toBe("Find in raid, then hand in");
    const give = { ...find, foundInRaid: false, ids: ["a", "b"], count: 1 };
    expect(stepLine(made, give)).toBe("Hand in The gas");
    expect(stepNotes(made, give)).toBe("Hand in. It doesn’t have to be found in raid");
  });

  it("keeps the game's words when several items count", () => {
    const any = makeStep("Hand over any fuel", {
      ids: ["a", "b"],
      text: "Hand over any fuel",
      kind: "handIn",
      foundInRaid: true,
      items: ["gas", "wire"],
    });
    expect(stepLine(made, any)).toBe("Hand over any fuel");
    expect(stepTitle(made, any)).toBe("Hand over any fuel");
    expect(stepNotes(made, any)).toBe("Find in raid, then hand in. Or 1 other that counts");
    expect(stepNotes(made, { ...any, items: ["gas", "wire", "marker"] })).toMatch(
      /Or 2 others that count$/,
    );
  });

  it("drops the map the page already names, and no other", () => {
    const shoot = step("Shooter Born in Heaven", "Customs or Lighthouse");
    expect(stepLine(real, shoot, "customs")).toBe(shoot.text);
    const cargo = step("The Extortionist", "hidden valuable cargo on Customs");
    expect(stepLine(real, cargo, "customs")).toBe("Locate and obtain the hidden valuable cargo");
    expect(stepLine(real, cargo)).toBe(cargo.text);
    expect(stepLine(real, cargo, "woods")).toBe(cargo.text);
    const many = makeStep("many", {
      text: "Eliminate Scavs on Customs, Woods, or Reserve",
      maps: ["customs", "woods", "reserve"],
    });
    expect(stepLine(real, many, "customs")).toBe(many.text);
  });

  it("says when Factory counts at one time of day only", () => {
    const night = step("Night Sweep", "hooded men");
    expect(stepLine(real, night)).toBe(`${night.text}, at night only on Factory`);
    expect(stepLine(real, night, "factory")).toBe(`${night.text}, at night only`);
    expect(stepLine(real, night, "customs")).toBe(night.text);
    const factory = { ...night, maps: ["factory"] };
    expect(stepLine(real, factory)).toBe(`${night.text}, at night only`);
    expect(stepNotes(real, { ...night, time: "day" })).toBe("Factory by day only");
  });

  it("leaves the time out when the text has it", () => {
    const text = "Eliminate Scavs on daytime Factory";
    const day = makeStep("s", { text, maps: ["factory"], time: "day" });
    expect(stepLine(made, day)).toBe(text);
    expect(stepNotes(made, day)).toBe("");
  });

  it("names the item a find leaves out", () => {
    const find = makeStep("Obtain the key", { kind: "findItem", items: ["key-a"], optional: true });
    expect(stepLine(made, find)).toBe("Obtain the key (The key-a)");
    expect(stepNotes(made, find)).toBe("The key-a. Optional");
  });

  it("lists the keys once each, and counts the ones past two that fit", () => {
    const locked = makeStep("s", {
      keys: [["key-a"], ["key-a"], ["key-b", "key-c"], ["key-c", "key-a", "key-b"]],
    });
    expect(stepNotes(made, locked)).toBe(
      "Needs The key-a, The key-b or The key-c and The key-c or 2 other keys",
    );
  });
});
