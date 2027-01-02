import {
  FLEA_FEE_RATE,
  fleaPriceFromTuple,
  STATION,
  traderOfferGate,
  type HideoutItem,
  type PriceTable,
} from "@tarkov/data";
import { traderName } from "./book.js";
import { levelOf, type HideoutPlayer } from "./player.js";

/** A player, and the prices of the hour: `null` while they load, or when they can't be had. */
export interface Market extends HideoutPlayer {
  readonly prices: PriceTable | null;
}

/** How the player can buy one of an item. `unpriced` is open to them at a price not known. */
export type Purchase =
  | { readonly state: "priced"; readonly seller: string; readonly priceRUB: number }
  | { readonly state: "unpriced"; readonly seller: string }
  | { readonly state: "none" };

/** What a number of an item brings in, sold where it brings most. */
export interface Sale {
  /** A trader's slug, or `null` for the flea market. */
  readonly trader: string | null;
  readonly priceRUB: number;
  /** What the flea market keeps. */
  readonly feeRUB: number;
}

const ROUBLES = "5449016a4bdc2d6f028b456f";
const CURRENCY: Readonly<Record<string, string>> = {
  [ROUBLES]: "₽",
  "5696686a4bdc2da3298b456a": "$",
  "569668774bdc2da2298b4568": "€",
};

export const isRoubles = (item: string): boolean => item === ROUBLES;

/** "$25,000", or "25,000 GP coins" for money without a sign. */
export function moneyText({ book }: HideoutPlayer, item: string, count: number): string {
  const amount = count.toLocaleString("en-US");
  const sign = CURRENCY[item];
  return sign === undefined
    ? `${amount} ${book.data.items[item]?.name ?? "of another currency"}`
    : sign + amount;
}

/** Whether the flea market sells an item, and to this player: `level` is what they need. */
export function fleaAccess(
  { gate }: Pick<HideoutPlayer, "gate">,
  item: HideoutItem,
): { readonly state: "open" | "off" | "never" } | { readonly state: "level"; level: number } {
  if (item.fleaLevel === null) return { state: "never" };
  if (gate === null) return { state: "open" };
  if (!gate.flea) return { state: "off" };
  return gate.level >= item.fleaLevel
    ? { state: "open" }
    : { state: "level", level: item.fleaLevel };
}

/**
 * The cheapest flea listing of an item, whoever can buy it. `null` when there is none, and
 * `undefined` when that isn't known.
 */
export function fleaPrice({ prices }: Market, item: string): number | null | undefined {
  const tuple = prices?.items[item];
  // A listing at 0 isn't a price.
  return tuple === undefined ? undefined : fleaPriceFromTuple(tuple) || null;
}

/** The cheapest way for this player to buy one of an item. */
export function purchase(market: Market, id: string): Purchase {
  if (isRoubles(id)) return { state: "priced", seller: "", priceRUB: 1 };
  const { book, gate, prices } = market;
  const item = book.data.items[id];
  if (item === undefined) return { state: "none" };
  const open = item.offers.filter(
    ({ trader, level, quest }) =>
      traderOfferGate({ traderNormalizedName: trader, minLevel: level, quest }, gate).state ===
      "open",
  );
  const priced = open.flatMap(({ trader, priceKey }) => {
    const priceRUB = prices?.trader[priceKey] ?? null;
    return priceRUB === null ? [] : [{ seller: traderName(book, trader), priceRUB }];
  });
  const isOnFlea = fleaAccess(market, item).state === "open";
  const listing = isOnFlea ? fleaPrice(market, id) : null;
  if (typeof listing === "number") priced.push({ seller: "Flea", priceRUB: listing });
  const [cheapest] = priced.sort((a, b) => a.priceRUB - b.priceRUB);
  if (cheapest !== undefined) return { state: "priced", ...cheapest };
  const [offer] = [...open].sort((a, b) => a.level - b.level);
  if (offer !== undefined) {
    return { state: "unpriced", seller: `${traderName(book, offer.trader)} LL${offer.level}` };
  }
  return listing === undefined ? { state: "unpriced", seller: "Flea" } : { state: "none" };
}

/** What one of an item costs the player, or `null` when they can't buy it or it isn't known. */
export function unitPrice(market: Market, item: string): number | null {
  const found = purchase(market, item);
  return found.state === "priced" ? found.priceRUB : null;
}

/**
 * The flea market's fee for `count` of an item listed at `priceRUB` each: 5% of both what the game
 * says it is worth and the price, each weighed by how far the two are apart.
 */
export function fleaFee(basePrice: number, priceRUB: number, count: number): number {
  const worth = basePrice * count;
  const price = priceRUB * count;
  const under = Math.log10(worth / price);
  const over = -under;
  return (
    worth * FLEA_FEE_RATE * 4 ** (price < worth ? under ** 1.08 : under) +
    price * FLEA_FEE_RATE * 4 ** (price < worth ? over : over ** 1.08)
  );
}

/** What is left of the fee with the Intelligence Center at level 3, which takes 30% off. */
const feeShare = (player: HideoutPlayer): number =>
  levelOf(player, STATION.intelligenceCenter) >= 3 ? 0.7 : 1;

/** Whether the player could sell an item on the flea, and nobody knows for how much. */
export function lacksFleaPrice(market: Market, id: string): boolean {
  const item = market.book.data.items[id];
  if (item === undefined || market.prices === null) return false;
  return fleaAccess(market, item).state === "open" && typeof fleaPrice(market, id) !== "number";
}

/** Where `count` of an item sells best. `null` when nobody takes it, or while prices aren't known. */
export function bestSale(market: Market, id: string, count: number): Sale | null {
  const item = market.book.data.items[id];
  if (item === undefined || market.prices === null) return null;
  // Without what the game says it is worth, the flea market's fee can't be worked out.
  const sales: Sale[] = [];
  const listing = fleaAccess(market, item).state === "open" ? fleaPrice(market, id) : null;
  if (typeof listing === "number" && item.basePrice > 0) {
    const feeRUB = fleaFee(item.basePrice, listing, count) * feeShare(market);
    sales.push({ trader: null, priceRUB: listing * count, feeRUB });
  }
  if (item.sell !== null) {
    sales.push({ trader: item.sell.trader, priceRUB: item.sell.priceRUB * count, feeRUB: 0 });
  }
  const kept = ({ priceRUB, feeRUB }: Sale) => priceRUB - feeRUB;
  return sales.sort((a, b) => kept(b) - kept(a))[0] ?? null;
}
