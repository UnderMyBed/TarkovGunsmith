import { describe, expect, it } from "vitest";
import { ALL_MAPS, chosenMap, holdQuest, placeOf, questMaps } from "./maps.js";
import { at, makeQuest, makeStep } from "./testing.js";
import { questView } from "./view.js";

const on = (id: string, ...maps: string[]) => makeStep(id, { maps });
const anyRaid = makeStep("any", { where: "anyRaid" });
const noRaid = makeStep("no", { where: "noRaid" });
const unlisted = makeStep("un");

const quests = [
  makeQuest("a", { steps: [on("a1", "customs"), on("a2", "customs", "woods"), noRaid] }),
  makeQuest("b", { steps: [on("b1", "woods"), anyRaid] }),
  makeQuest("c", { steps: [on("c1", "factory"), on("c2", "woods")] }),
  makeQuest("d", { steps: [anyRaid, unlisted, noRaid] }),
  makeQuest("e", { steps: [unlisted, noRaid] }),
  makeQuest("f", { steps: [noRaid] }),
  makeQuest("g", { steps: [makeStep("g1", { maps: ["customs"], optional: true })] }),
];
const active = quests.map((quest) => quest.slug);
const view = questView(at(quests, { active }));
const shown = (maps: ReturnType<typeof questMaps>) => maps.map((m) => `${m.name} ${m.count}`);

describe("questMaps", () => {
  it("counts each of the player's quests once on every map it has a step left on", () => {
    expect(shown(questMaps(view))).toEqual(["Woods 3", "Customs 1", "Factory 1"]);
  });

  it("counts only what is left", () => {
    const progress = { a1: 1, a2: 1 };
    expect(shown(questMaps(questView(at(quests, { active, progress }))))).toEqual([
      "Woods 2",
      "Factory 1",
    ]);
  });

  it("is empty with no quests", () => {
    expect(questMaps(questView(at(quests)))).toEqual([]);
  });
});

describe("chosenMap", () => {
  const maps = questMaps(view);

  it("is the map with most to do until the player picks one", () => {
    expect(chosenMap(maps, null)).toBe("woods");
    expect(chosenMap(maps, "factory")).toBe("factory");
    expect(chosenMap(maps, ALL_MAPS)).toBeNull();
  });

  it("goes back to that one when nothing is left on the picked one", () => {
    expect(chosenMap(maps, "the-lab")).toBe("woods");
    expect(chosenMap([], "the-lab")).toBeNull();
  });
});

describe("placeOf", () => {
  it("tells where the player can work on a quest", () => {
    expect(quests.map((quest) => placeOf(view, quest, "customs"))).toEqual([
      "here",
      "otherMaps",
      "otherMaps",
      "anyMap",
      "unlisted",
      "noRaid",
      "ready",
    ]);
  });

  it("keeps a quest where it was while the player ticks its steps", () => {
    const quest = quests[2]!;
    const hold = holdQuest(view, quest, "factory", null);
    const ticked = questView(at(quests, { active, progress: { c1: 1 } }));
    expect(placeOf(ticked, quest, "factory")).toBe("otherMaps");
    expect(placeOf(ticked, quest, "factory", hold)).toBe("here");
    expect(holdQuest(ticked, quest, "factory", hold)).toBe(hold);
    expect(placeOf(ticked, quest, "customs", hold)).toBe("otherMaps");
    expect(placeOf(ticked, quests[1]!, "factory", hold)).toBe("otherMaps");
  });

  it("keeps the map too, when that was the last step on it", () => {
    const hold = holdQuest(view, quests[2]!, "factory", null);
    const ticked = questView(at(quests, { active, progress: { c1: 1 } }));
    expect(chosenMap(questMaps(ticked), "factory")).toBe("woods");
    expect(shown(questMaps(ticked, hold))).toEqual(["Woods 3", "Customs 1", "Factory 0"]);
    expect(chosenMap(questMaps(ticked, hold), "factory")).toBe("factory");
  });

  it("holds nothing with all maps shown", () => {
    expect(holdQuest(view, quests[0]!, null, null)).toBeNull();
  });
});
