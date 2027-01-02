import type { ItemCount, Upgrade } from "./book.js";
import { itemName, type HideoutView } from "./needs.js";
import { have, held } from "./player.js";
import { isRoubles, moneyText, unitPrice } from "./prices.js";
import { whereToFind, whereToGet } from "./where.js";
import { rub } from "./words.js";

/** An item to tick off or count. Pass `key` and `count` to `tickItem` and `setItemCount`. */
export interface ItemLine extends ItemCount {
  readonly name: string;
  readonly note: string;
  /** All the player has, which can be more than `count`. */
  readonly held: number;
  readonly isDone: boolean;
}

export const itemLine = (view: HideoutView, one: ItemCount): ItemLine => ({
  ...one,
  name: itemName(view, one.item),
  note: one.foundInRaid ? whereToFind(view, one.item) : whereToGet(view, one.item),
  held: held(view, one.key),
  isDone: have(view, one) >= one.count,
});

/** Money an upgrade takes, which isn't counted. */
export interface CashLine {
  readonly item: string;
  readonly name: string;
  /** "$25,000". */
  readonly amount: string;
  /** "About ₽4,450,000", or "" for roubles and for what has no price. */
  readonly note: string;
}

export const cashLines = (view: HideoutView, { data }: Upgrade): readonly CashLine[] =>
  data.cash.map(({ item, count }) => {
    const price = isRoubles(item) ? null : unitPrice(view, item);
    return {
      item,
      name: itemName(view, item),
      amount: moneyText(view, item, count),
      note: price === null ? "" : `About ${rub(price * count)}`,
    };
  });
