import { expect, it } from "vitest";
import { at, makeQuest } from "./testing.js";
import { questView } from "./view.js";

const quests = [
  makeQuest("a"),
  makeQuest("b"),
  makeQuest("c"),
  makeQuest("usec", { faction: "USEC" }),
  makeQuest("bear", { faction: "BEAR" }),
];
const slugs = (list: readonly { slug: string }[]) => list.map((quest) => quest.slug);

it("keeps the player's quests in the order they were added", () => {
  const view = questView(at(quests, { active: ["c", "a"] }));
  expect(slugs(view.yours)).toEqual(["c", "a"]);
  expect([view.states.get("c"), view.states.get("b")]).toEqual(["active", "open"]);
});

it("leaves out stored quests the data doesn't have", () => {
  const view = questView(at(quests, { active: ["gone", "a"], done: ["old"], failed: ["lost"] }));
  expect(slugs(view.yours)).toEqual(["a"]);
  expect([...view.states.keys()]).toEqual(slugs(quests));
});

it("leaves out the other side's quests, everywhere", () => {
  const view = questView(at(quests, { faction: "USEC", active: ["bear", "usec"] }));
  expect(slugs(view.quests)).toEqual(["a", "b", "c", "usec"]);
  expect(slugs(view.yours)).toEqual(["usec"]);
  expect(view.states.has("bear")).toBe(false);
});

it("shows both sides' quests until one is chosen", () => {
  expect(questView(at(quests)).quests).toHaveLength(5);
});

it("puts a quest in one place only, whatever is stored: done, then failed, then active", () => {
  const view = questView(at(quests, { active: ["a", "b"], failed: ["a", "b"], done: ["a"] }));
  expect([view.states.get("a"), view.states.get("b")]).toEqual(["done", "failed"]);
  expect(view.yours).toEqual([]);
});

it("works with no quests at all", () => {
  expect(questView(at([])).quests).toEqual([]);
});
