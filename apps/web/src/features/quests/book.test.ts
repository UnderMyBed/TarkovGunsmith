import { expect, it } from "vitest";
import { fold, itemName, mapName, questBook, shortMapName, traderRank } from "./book.js";
import { afterDone, makeData, makeQuest } from "./testing.js";

const slugs = (quests: readonly { slug: string }[] | undefined) => quests?.map((q) => q.slug);

it("finds what waits for a quest, and what fails with it", () => {
  const book = questBook(
    makeData(
      makeQuest("a"),
      makeQuest("b", { after: afterDone("a") }),
      makeQuest("c", { after: [{ quest: "a", statuses: ["failed"] }] }),
      makeQuest("d", { pools: [{ atLeast: 1, quests: ["a", "b"] }], after: afterDone("a") }),
      makeQuest("e", { failsWith: ["a"] }),
    ),
  );
  expect(slugs(book.leadsTo.get("a"))).toEqual(["b", "d"]);
  expect(slugs(book.waiting.get("a"))).toEqual(["b", "c", "d"]);
  expect(slugs(book.failing.get("a"))).toEqual(["e"]);
  expect(book.leadsTo.get("e")).toBeUndefined();
});

it("names things, and falls back to what it has for one it doesn't know", () => {
  const book = questBook(makeData());
  const data = {
    ...book.data,
    items: { gun: { name: "SV-98 rifle Default", shortName: "SV-98 Default" } },
  };
  expect(itemName({ data }, "gun")).toBe("SV-98 rifle");
  expect(itemName({ data }, "gone")).toBe("gone");
  expect([mapName(book, "streets-of-tarkov"), mapName(book, "gone")]).toEqual([
    "Streets of Tarkov",
    "gone",
  ]);
  expect([shortMapName(book, "streets-of-tarkov"), shortMapName(book, "woods")]).toEqual([
    "Streets",
    "Woods",
  ]);
});

it("orders traders as the game does, with an unknown one last", () => {
  const traders = ["new-one", "lightkeeper", "ref", "jaeger", "fence", "prapor"];
  expect(traders.sort((a, b) => traderRank(a) - traderRank(b))).toEqual([
    "prapor",
    "jaeger",
    "fence",
    "ref",
    "lightkeeper",
    "new-one",
  ]);
});

it("folds case, punctuation and either kind of apostrophe away", () => {
  expect(fold("  Pets Won't Need It - Part 1 ")).toBe("pets wont need it part 1");
  expect(fold("won’t")).toBe("wont");
  expect(fold(".*(")).toBe("");
});
