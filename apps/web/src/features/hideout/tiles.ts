import { listed, plural } from "../text/words.js";
import { upgradeName, type Upgrade } from "./book.js";
import { readyMaker } from "./crafts.js";
import { cashInRoubles, cashOf, itemName, needsOf, type HideoutView, type Need } from "./needs.js";
import { moneyText, purchase } from "./prices.js";
import { whereToGet } from "./where.js";
import { shortRub } from "./words.js";

/** One item to get, above the list. */
export interface ItemTile {
  readonly need: Need;
  readonly name: string;
  readonly text: string;
  /** "13/46". */
  readonly progress: string;
  /** "Bundle of wires, you have 13 of 46". */
  readonly label: string;
}

export interface ItemTiles {
  /** Only ones found in raid will do. */
  readonly find: readonly ItemTile[];
  readonly buy: readonly ItemTile[];
  /** What the ones to buy cost, and what that leaves out. */
  readonly costText: string;
  /** As long as `costText` is likely to be, to keep its place while prices load. */
  readonly costRoom: string;
}

/** How many tiles to show before the player asks for all. */
export const TILE_LIMIT = 6;

function findText(view: HideoutView, { item, upgrades }: Need): string {
  const quests = view.questNeeds.get(item);
  const isMade = readyMaker(view, item) !== null;
  return (
    (isMade ? "You can craft it. " : "") +
    listed(upgrades.map(upgradeName), 2) +
    (quests === undefined
      ? ""
      : `, plus ${quests.count} for ${quests.quests.length === 1 ? "a quest" : "quests"}`)
  );
}

function tile(view: HideoutView, need: Need): ItemTile {
  const name = itemName(view, need.item);
  return {
    need,
    name,
    text: need.foundInRaid ? findText(view, need) : whereToGet(view, need.item),
    progress: `${need.have}/${need.count}`,
    label: `${name}, you have ${need.have} of ${need.count}`,
  };
}

function costText(view: HideoutView, needs: readonly Need[], upgrades: readonly Upgrade[]) {
  let total = 0;
  let unbuyable = 0;
  let unpriced = 0;
  for (const { item, count, have } of needs) {
    if (have >= count) continue;
    const found = purchase(view, item);
    if (found.state === "none") unbuyable += 1;
    else if (found.state === "unpriced") unpriced += 1;
    else total += found.priceRUB * (count - have);
  }
  const cash = cashOf(upgrades);
  const inRoubles = cashInRoubles(view, cash);
  const known = inRoubles.priceRUB > 0 ? [shortRub(inRoubles.priceRUB)] : [];
  const money = [
    ...known,
    ...inRoubles.unpriced.map((item) => moneyText(view, item, cash.get(item) ?? 0)),
  ];
  const start = () => {
    if (total > 0) return `At least ${shortRub(total)} for what you can buy now`;
    if (view.prices === null && unpriced > 0) return "No prices right now, so the cost isn’t known";
    return unpriced > 0 ? "" : "Nothing you can buy now";
  };
  const parts = [
    start(),
    unpriced > 0 && view.prices !== null
      ? `${plural(unpriced, "item")} with no price right now`
      : "",
    unbuyable > 0 ? `${plural(unbuyable, "item")} you can’t buy yet` : "",
    money.length > 0 ? `Plus ${listed(money)} in cash to build` : "",
  ];
  return `${parts.filter(Boolean).join(". ")}.`;
}

function costRoom(view: HideoutView, needs: readonly Need[], upgrades: readonly Upgrade[]) {
  const states = needs
    .filter(({ have, count }) => have < count)
    .map(({ item }) => purchase(view, item).state);
  const unbuyable = states.filter((state) => state === "none").length;
  const parts = [
    unbuyable < states.length
      ? "At least ₽0.0 million for what you can buy now"
      : "Nothing you can buy now",
    unbuyable > 0 ? `${plural(unbuyable, "item")} you can’t buy yet` : "",
    cashOf(upgrades).size > 0 ? "Plus ₽0.0 million in cash to build" : "",
  ];
  return `${parts.filter(Boolean).join(". ")}.`;
}

/**
 * The items some upgrades still need. `kept` is the chosen one's key, which stays when the player
 * has them all. Only the order of `buy` depends on prices.
 */
export function itemTiles(
  view: HideoutView,
  upgrades: readonly Upgrade[],
  kept: string | null = null,
): ItemTiles {
  const needs = [...needsOf(view, upgrades).values()].filter(
    (need) => need.have < need.count || need.key === kept,
  );
  const find = needs
    .filter((need) => need.foundInRaid)
    .sort((a, b) => b.upgrades.length - a.upgrades.length || b.count - a.count);
  // What the player can't buy comes first, and what has no price last. The whole count is priced,
  // so that nothing moves as they get more.
  const rank = (need: Need) => {
    const found = purchase(view, need.item);
    if (found.state === "none") return Infinity;
    return found.state === "priced" ? found.priceRUB * need.count : -1;
  };
  const buy = needs
    .filter((need) => !need.foundInRaid)
    .map((need) => ({ need, rank: rank(need) }))
    .sort((a, b) => (a.rank === b.rank ? 0 : b.rank - a.rank))
    .map(({ need }) => need);
  return {
    find: find.map((need) => tile(view, need)),
    buy: buy.map((need) => tile(view, need)),
    costText: costText(view, buy, upgrades),
    costRoom: costRoom(view, buy, upgrades),
  };
}
