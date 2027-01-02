import type { Quest, QuestStep } from "@tarkov/data";
import { listed, upperFirst } from "../text/words.js";
import { itemName, mapName } from "./book.js";
import { anyOf, stepCount, stepsLeft } from "./steps.js";
import type { QuestView } from "./view.js";

/** One thing to take on a raid, or to keep from one. */
export interface QuestTile {
  readonly key: string;
  /** To picture it by. */
  readonly item: string | null;
  readonly name: string;
  /** "×5", or "" for one or for something that isn't counted. */
  readonly countText: string;
  /** The player's quests it is for, oldest first. */
  readonly quests: readonly Quest[];
  readonly questText: string;
}

interface Pile {
  readonly key: string;
  readonly kind: "key" | "gear" | "item";
  readonly label: string | null;
  /** Ids that will do, any of them, for every quest it is for. */
  items: readonly string[];
  count: number;
  readonly quests: Set<Quest>;
}

/** Steps that use up or leave behind an item the player brings. */
const USES_ITEM: ReadonlySet<string> = new Set(["mark", "plantItem", "useItem"]);
const ORDER = { key: 0, gear: 1, item: 2 } as const;

function pileUp(piles: Map<string, Pile>, next: Omit<Pile, "quests">, quest: Quest): void {
  const pile = piles.get(next.key);
  if (pile === undefined) {
    piles.set(next.key, { ...next, quests: new Set([quest]) });
    return;
  }
  // The first item is the same, so at least that one is left.
  if (pile.label === null) pile.items = pile.items.filter((id) => next.items.includes(id));
  pile.count += next.count;
  pile.quests.add(quest);
}

function tile(view: QuestView, { key, kind, label, items, count, quests }: Pile): QuestTile {
  const names = items.map((id) => itemName(view.book, id));
  return {
    key,
    item: items[0] ?? null,
    name: label ?? anyOf(names, kind === "key" ? "other keys" : "others"),
    countText: count > 1 ? `×${count.toLocaleString("en-US")}` : "",
    quests: [...quests],
    questText: listed(
      [...quests].map((quest) => quest.name),
      2,
    ),
  };
}

/** What the steps left on `map` need brought, or on every map for `null`. */
export function takeTiles(view: QuestView, map: string | null): readonly QuestTile[] {
  const piles = new Map<string, Pile>();
  const take = (quest: Quest, step: QuestStep) => {
    for (const items of step.keys) {
      if (items.length === 0) continue;
      const key = `key ${items[0]}`;
      pileUp(piles, { key, kind: "key", label: null, items, count: 0 }, quest);
    }
    if (step.optional) return;
    if (step.gear !== null) {
      const { item } = step.gear;
      const label = upperFirst(step.gear.label);
      const items = item === null ? [] : [item];
      pileUp(piles, { key: `gear ${label}`, kind: "gear", label, items, count: 0 }, quest);
    }
    if (USES_ITEM.has(step.kind) && step.items.length > 0) {
      const { items } = step;
      const count = step.count - stepCount(view.progress, step);
      pileUp(piles, { key: `item ${items[0]}`, kind: "item", label: null, items, count }, quest);
    }
  };
  for (const quest of view.yours) {
    if (stepsLeft(view.progress, quest).length === 0) continue;
    for (const step of quest.steps) {
      if (stepCount(view.progress, step) >= step.count) continue;
      const isHere =
        step.maps.length === 0 ? !step.optional : map === null || step.maps.includes(map);
      if (isHere) take(quest, step);
    }
  }
  return [...piles.values()]
    .sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || b.quests.size - a.quests.size)
    .map((pile) => tile(view, pile));
}

export function takeText(view: QuestView, map: string | null): { title: string; none: string } {
  if (map === null) return { title: "Take on your raids", none: "Nothing special." };
  const name = mapName(view.book, map);
  return {
    title: `Take to ${name}`,
    none: `Nothing special. Your quests on ${name} need no keys or items.`,
  };
}

/** What a step calls the items that count, or "" when it only says to find them. */
function choiceName(text: string): string {
  const what = text
    .replace(/^(?:find|hand over|obtain)\b/i, "")
    .replace(/^ (?:the|any)\b/, "")
    .replace(/^(?: items?)?(?: found)? in raid\b:?/, "")
    .replace(/^ items?\b:?/, "")
    .replace(/^ from the\b/, "")
    .replace(/ in raid$/, "");
  return upperFirst(what.trim());
}

/** What to hang on to when it is found in raid, on any map. */
export function keepTiles(view: QuestView): readonly QuestTile[] {
  const piles = new Map<string, Pile>();
  for (const quest of view.yours) {
    for (const step of stepsLeft(view.progress, quest)) {
      const { items } = step;
      if (!step.foundInRaid || items.length === 0) continue;
      const label = items.length === 1 ? null : choiceName(step.text) || null;
      const key = label === null ? items.join(" ") : `any ${label}`;
      const count = step.count - stepCount(view.progress, step);
      pileUp(piles, { key, kind: "item", label, items, count }, quest);
    }
  }
  const tiles = [...piles.values()].map((pile) => tile(view, pile));
  const isShared = (name: string) => tiles.filter((other) => other.name === name).length > 1;
  // A choice, such as every dogtag of one side, can carry the name of one of its items.
  return tiles.map((one) =>
    isShared(one.name)
      ? { ...one, name: `${one.name}, ${piles.get(one.key)?.label == null ? "one" : "any"} kind` }
      : one,
  );
}
