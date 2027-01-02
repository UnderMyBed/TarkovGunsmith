import { itemKey, type HideoutCraft } from "@tarkov/data";
import { listed, quoted } from "../text/words.js";
import { upgradeName } from "./book.js";
import type { HideoutView } from "./needs.js";
import { levelOf, type HideoutPlayer } from "./player.js";
import {
  bestSale,
  lacksFleaPrice,
  purchase,
  type Market,
  type Purchase,
  type Sale,
} from "./prices.js";

/** What keeps a craft from being started, station first. */
export type CraftState = "ready" | "level" | "quest" | "questItem";

/** The craft's quest counts as done without a profile and in basic mode, as a trader's does. */
export function craftState(player: HideoutPlayer, craft: HideoutCraft): CraftState {
  const { gate } = player;
  if (levelOf(player, craft.station) < craft.level) return "level";
  if (craft.questItem) return "questItem";
  const isQuestDone =
    craft.quest === null ||
    gate?.mode !== "advanced" ||
    (gate.completedQuests ?? []).includes(craft.quest);
  return isQuestDone ? "ready" : "quest";
}

/** A craft that makes the item and can be started now. */
export const readyMaker = (player: HideoutPlayer, item: string): HideoutCraft | null =>
  player.book.makers.get(item)?.find((craft) => craftState(player, craft) === "ready") ?? null;

export interface CraftPart {
  readonly part: HideoutCraft["parts"][number];
  readonly purchase: Purchase;
}

/** What a craft costs and brings in. */
export interface CraftSum {
  readonly parts: readonly CraftPart[];
  /** Used up, and not for sale to the player. */
  readonly unbuyable: readonly CraftPart[];
  /** Used up, at a price not known. */
  readonly unpriced: readonly CraftPart[];
  /** Of the parts used up that have a price. Ones handed back cost nothing. */
  readonly costRUB: number;
  readonly sale: Sale | null;
  /** Whether the flea would take it, at a price not known, so that `sale` is only a trader's. */
  readonly lacksFleaPrice: boolean;
  /** `null` unless every part has a price and somebody buys the product. */
  readonly profitRUB: number | null;
}

export function craftSum(market: Market, { makes, parts }: HideoutCraft): CraftSum {
  const all = parts.map((part) => ({ part, purchase: purchase(market, part.item) }));
  const used = all.filter(({ part }) => !part.tool);
  const unbuyable = used.filter((one) => one.purchase.state === "none");
  const unpriced = used.filter((one) => one.purchase.state === "unpriced");
  const costRUB = used.reduce(
    (sum, { part, purchase: found }) =>
      sum + (found.state === "priced" ? found.priceRUB * part.count : 0),
    0,
  );
  const sale = bestSale(market, makes.item, makes.count);
  const isKnown = sale !== null && unbuyable.length === 0 && unpriced.length === 0;
  return {
    parts: all,
    unbuyable,
    unpriced,
    costRUB,
    sale,
    lacksFleaPrice: lacksFleaPrice(market, makes.item),
    profitRUB: isKnown ? sale.priceRUB - sale.feeRUB - costRUB : null,
  };
}

/**
 * What still needs an item found in raid, next upgrades first: "5 for Illumination 3, 3 for “The
 * Extortionist”". "" when nothing does.
 */
export function wantedFor({ nextNeeds, questNeeds }: HideoutView, item: string): string {
  const need = nextNeeds.get(itemKey(item, true));
  const quests = questNeeds.get(item)?.quests ?? [];
  return [
    ...(need !== undefined && need.have < need.count
      ? [`${need.count - need.have} for ${listed(need.upgrades.map(upgradeName), 2)}`]
      : []),
    ...quests.map(({ name, count }) => `${count} for ${quoted(name)}`),
  ].join(", ");
}
