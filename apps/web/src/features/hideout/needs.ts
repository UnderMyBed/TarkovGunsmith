import type { HideoutLog, PriceGate, PriceTable } from "@tarkov/data";
import type { HideoutBook, ItemCount, Upgrade } from "./book.js";
import { have, hideoutPlayer, type HideoutPlayer } from "./player.js";
import { isRoubles, purchase, unitPrice, type Market } from "./prices.js";
import type { QuestNeeds } from "./quest-needs.js";
import { levelsLeft, missingItems, scopeUpgrades } from "./upgrades.js";

/** All that some upgrades need of one item. */
export interface Need extends ItemCount {
  /** Never more than they need. */
  readonly have: number;
  readonly upgrades: readonly Upgrade[];
}

/** Everything the page shows, worked out once for a player's hideout, profile and the prices. */
export interface HideoutView extends Market {
  readonly questNeeds: QuestNeeds;
  /** What the next upgrades need, by key. */
  readonly nextNeeds: ReadonlyMap<string, Need>;
  /** What everything left needs, by key. */
  readonly allNeeds: ReadonlyMap<string, Need>;
}

export function needsOf(player: HideoutPlayer, upgrades: readonly Upgrade[]): Map<string, Need> {
  const needs = new Map<string, Need>();
  for (const upgrade of upgrades) {
    for (const one of upgrade.items) {
      const known = needs.get(one.key);
      const need = { ...one, count: one.count + (known?.count ?? 0) };
      needs.set(one.key, {
        ...need,
        have: have(player, need),
        upgrades: [...(known?.upgrades ?? []), upgrade],
      });
    }
  }
  return needs;
}

export function hideoutView(input: {
  readonly book: HideoutBook;
  readonly log: HideoutLog;
  readonly gate: PriceGate;
  readonly prices: PriceTable | null;
  readonly questNeeds: QuestNeeds;
}): HideoutView {
  const player = { ...hideoutPlayer(input), prices: input.prices, questNeeds: input.questNeeds };
  return {
    ...player,
    nextNeeds: needsOf(player, scopeUpgrades(player, "next")),
    allNeeds: needsOf(player, levelsLeft(player)),
  };
}

/** The name of an item of the hideout, or of one only a quest needs. */
export const itemName = (
  { book, questNeeds }: Pick<HideoutView, "book" | "questNeeds">,
  item: string,
): string => book.data.items[item]?.name ?? questNeeds.get(item)?.name ?? item;

/** The money some upgrades take, in each currency. */
export function cashOf(upgrades: readonly Upgrade[]): ReadonlyMap<string, number> {
  const cash = new Map<string, number>();
  for (const { item, count } of upgrades.flatMap(({ data }) => data.cash)) {
    cash.set(item, count + (cash.get(item) ?? 0));
  }
  return cash;
}

/** Money in roubles, and the currencies left out because their price isn't known. */
export function cashInRoubles(
  market: Market,
  cash: ReadonlyMap<string, number>,
): { readonly priceRUB: number; readonly unpriced: readonly string[] } {
  let priceRUB = 0;
  const unpriced: string[] = [];
  for (const [item, count] of cash) {
    const price = isRoubles(item) ? 1 : unitPrice(market, item);
    if (price === null) unpriced.push(item);
    else priceRUB += price * count;
  }
  return { priceRUB, unpriced };
}

/** What an upgrade still costs, counting the player's items as if it is built first. */
export interface UpgradeCost {
  /** What can be bought now, and the cash. */
  readonly priceRUB: number;
  /** Items to find, because bought ones don't count or the player can't buy them. */
  readonly toFind: number;
  /** Things left out of `priceRUB` because their price isn't known. */
  readonly unpriced: number;
}

export function upgradeCost(market: Market, upgrade: Upgrade): UpgradeCost {
  const cash = cashInRoubles(market, cashOf([upgrade]));
  let { priceRUB } = cash;
  let unpriced = cash.unpriced.length;
  let toFind = 0;
  for (const need of missingItems(market, upgrade)) {
    const found = need.foundInRaid ? null : purchase(market, need.item);
    if (found === null || found.state === "none") toFind += 1;
    else if (found.state === "unpriced") unpriced += 1;
    else priceRUB += found.priceRUB * (need.count - have(market, need));
  }
  return { priceRUB, toFind, unpriced };
}
