import { stationName, traderName } from "./book.js";
import { readyMaker } from "./crafts.js";
import { fleaAccess, fleaPrice, purchase, type Market } from "./prices.js";
import { rub } from "./words.js";

/** Where to get an item that has to be found in raid. */
export function whereToFind(market: Market, item: string): string {
  const craft = readyMaker(market, item);
  return craft === null
    ? "Found in raid only"
    : `Found in raid only. Your ${stationName(market.book, craft.station)} can craft it`;
}

/** The flea market level an item waits for, when somebody lists it or that isn't known. */
export function fleaLevelNeeded(market: Market, id: string): number | null {
  const item = market.book.data.items[id];
  if (item === undefined || fleaPrice(market, id) === null) return null;
  const access = fleaAccess(market, item);
  return access.state === "level" ? access.level : null;
}

/** Where to get an item any way the player can: "Flea ₽35,000", "On the flea at level 35". */
export function whereToGet(market: Market, item: string): string {
  const { book } = market;
  const found = purchase(market, item);
  if (found.state === "priced") return `${found.seller} ${rub(found.priceRUB)}`.trim();
  if (found.state === "unpriced") return found.seller;
  const fleaLevel = fleaLevelNeeded(market, item);
  if (fleaLevel !== null) return `On the flea at level ${fleaLevel}`;
  const [offer] = (book.data.items[item]?.offers ?? [])
    .filter(({ quest }) => quest === null)
    .sort((a, b) => a.level - b.level);
  if (offer !== undefined) return `${traderName(book, offer.trader)} LL${offer.level}`;
  const craft = readyMaker(market, item);
  return craft === null
    ? "Find it or trade for it"
    : `Craft it in your ${stationName(book, craft.station)}`;
}
