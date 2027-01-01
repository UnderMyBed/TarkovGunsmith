import { describe, expect, it } from "vitest";
import type { QuestProgress } from "@tarkov/data";
import { keepTiles, takeTiles, takeText, type QuestTile } from "./raid.js";
import { at, makeQuest, makeStep } from "./testing.js";
import { questView } from "./view.js";

const view = (quests: ReturnType<typeof makeQuest>[], over: Partial<QuestProgress> = {}) =>
  questView(at(quests, { active: quests.map((quest) => quest.slug), ...over }));
const shown = (tiles: readonly QuestTile[]) =>
  tiles.map((tile) => `${tile.name}${tile.countText} (${tile.questText})`);

const marks = (id: string, map: string, count = 1) =>
  makeStep(id, { kind: "mark", maps: [map], items: ["marker"], count });
const door = (id: string, ...keys: string[][]) => makeStep(id, { maps: ["customs"], keys });

describe("what to take", () => {
  it("is keys, then gear, then items to use, most wanted first", () => {
    const gear = { label: "bolt-action rifle", item: "gas" };
    const quests = [
      makeQuest("a", { steps: [marks("a1", "customs", 2), door("a2", ["key-a"])] }),
      makeQuest("b", { steps: [marks("b1", "customs"), door("b2", ["key-b"])] }),
      makeQuest("c", { steps: [makeStep("c1", { where: "anyRaid", kind: "shoot", gear })] }),
      makeQuest("d", { steps: [door("d1", ["key-b"])] }),
    ];
    expect(shown(takeTiles(view(quests), "customs"))).toEqual([
      "The key-b (B and D)",
      "The key-a (A)",
      "Bolt-action rifle (C)",
      "The marker×3 (A and B)",
    ]);
  });

  it("leaves out other maps, finished steps and quests ready to hand in", () => {
    const quests = [
      makeQuest("a", { steps: [marks("a1", "customs", 3), marks("a2", "woods")] }),
      makeQuest("b", { steps: [marks("b1", "customs")] }),
    ];
    const some = view(quests, { progress: { a1: 1, b1: 1 } });
    expect(shown(takeTiles(some, "customs"))).toEqual(["The marker×2 (A)"]);
    expect(shown(takeTiles(some, null))).toEqual(["The marker×3 (A)"]);
    expect(takeTiles(some, "factory")).toEqual([]);
  });

  it("takes only the keys of an optional step, and only on its map", () => {
    const extra = makeStep("x", {
      maps: ["customs"],
      optional: true,
      kind: "mark",
      items: ["marker"],
      keys: [["key-a"]],
    });
    const quest = makeQuest("a", { steps: [extra, marks("a1", "woods")] });
    expect(shown(takeTiles(view([quest]), "customs"))).toEqual(["The key-a (A)"]);
    expect(shown(takeTiles(view([quest]), "woods"))).toEqual(["The marker (A)"]);
    const placeless = { ...extra, maps: [] };
    const other = makeQuest("a", { steps: [placeless, marks("a1", "woods")] });
    expect(shown(takeTiles(view([other]), null))).toEqual(["The marker (A)"]);
  });

  it("takes nothing for the optional steps of a quest ready to hand in", () => {
    const extra = { ...door("a2", ["key-a"]), optional: true };
    const quest = makeQuest("a", { steps: [marks("a1", "customs"), extra] });
    expect(takeTiles(view([quest], { progress: { a1: 1 } }), "customs")).toEqual([]);
  });

  it("needs a key of every set, and says which others fit", () => {
    const quest = makeQuest("a", { steps: [door("a1", ["key-a", "key-b"], ["key-c"])] });
    expect(shown(takeTiles(view([quest]), "customs"))).toEqual([
      "The key-a or The key-b (A)",
      "The key-c (A)",
    ]);
  });

  it("names only what suits every quest a tile is for", () => {
    const quests = [
      makeQuest("a", { steps: [door("a1", ["key-a", "key-b", "key-c"])] }),
      makeQuest("b", { steps: [door("b1", ["key-a", "key-c"])] }),
    ];
    expect(shown(takeTiles(view(quests), "customs"))).toEqual(["The key-a or The key-c (A and B)"]);
    expect(shown(takeTiles(view(quests.slice(0, 1)), "customs"))).toEqual([
      "The key-a or 2 other keys (A)",
    ]);
  });

  it("names at most two quests, and gives the page them all", () => {
    const quests = ["a", "b", "c"].map((slug) =>
      makeQuest(slug, { steps: [marks(slug, "customs")] }),
    );
    const [tile] = takeTiles(view(quests), "customs");
    expect(tile?.questText).toBe("A and 2 more");
    expect(tile?.quests).toEqual(quests);
  });

  it("has words for the heading and for nothing to take", () => {
    const empty = view([]);
    expect(takeText(empty, "streets-of-tarkov")).toEqual({
      title: "Take to Streets of Tarkov",
      none: "Nothing special. Your quests on Streets of Tarkov need no keys or items.",
    });
    expect(takeText(empty, null)).toEqual({
      title: "Take on your raids",
      none: "Nothing special.",
    });
  });
});

describe("what to keep", () => {
  const find = (id: string, text: string, count: number, ...items: string[]) =>
    makeStep(id, { kind: "handIn", foundInRaid: true, where: "anyRaid", text, count, items });

  it("adds up what is left to find in raid, over every quest", () => {
    const quests = [
      makeQuest("a", { steps: [find("a1", "Hand over gas", 3, "gas")] }),
      makeQuest("b", { steps: [find("b1", "Hand over gas", 2, "gas")] }),
      makeQuest("c", { steps: [makeStep("c1", { kind: "handIn", items: ["wire"] })] }),
    ];
    expect(shown(keepTiles(view(quests, { progress: { a1: 1 } })))).toEqual([
      "The gas×4 (A and B)",
    ]);
  });

  it("calls a choice of items what the game calls it", () => {
    const named = (text: string) =>
      keepTiles(view([makeQuest("a", { steps: [find("a1", text, 1, "gas", "wire")] })]))[0]?.name;
    expect(named("Hand over any found in raid medicine items")).toBe("Medicine items");
    expect(named("Hand over the found in raid items from the Drinks category")).toBe(
      "Drinks category",
    );
    expect(named("Find the item in raid: any Ushanka hat")).toBe("Any Ushanka hat");
    expect(named("Find the items from the Medkits category in raid")).toBe("Medkits category");
    expect(named("Find in raid")).toBe("The gas or The wire");
  });

  it("tells a choice from the one kind of it another quest wants", () => {
    const quests = [
      makeQuest("a", { steps: [find("a1", "Hand over the item: The gas", 2, "gas", "wire")] }),
      makeQuest("b", { steps: [find("b1", "Hand over gas", 1, "gas")] }),
    ];
    expect(shown(keepTiles(view(quests)))).toEqual([
      "The gas, any kind×2 (A)",
      "The gas, one kind (B)",
    ]);
    expect(shown(keepTiles(view(quests.slice(1))))).toEqual(["The gas (B)"]);
  });

  it("keeps a choice apart from one of its items", () => {
    const quests = [
      makeQuest("a", { steps: [find("a1", "Find any fuel", 1, "gas", "wire")] }),
      makeQuest("b", { steps: [find("b1", "Find gas", 1, "gas")] }),
    ];
    expect(shown(keepTiles(view(quests)))).toEqual(["Fuel (A)", "The gas (B)"]);
  });
});
