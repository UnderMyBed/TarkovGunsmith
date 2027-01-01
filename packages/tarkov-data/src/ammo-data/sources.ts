import { z } from "zod";
import { extractPrices } from "../prices/table.js";
import type { BarterItem } from "../queries/barters.js";
import { craftSchema, stationSchema } from "../queries/crafts.js";
import { createOfferCollector } from "../queries/shared/buy-for.js";
import {
  checkItemNames,
  readBarters,
  readTasks,
  readTraders,
  untranslated,
  type Fail,
} from "../snapshot/records.js";
import { namedItemSchema, once, read, type AmmoDocuments } from "./read.js";
import type { AmmoSource } from "./types.js";

/** What a barter or craft takes, with the prices it can be valued at. */
const ingredientSchema = namedItemSchema.extend({
  types: z.array(z.string()),
  avg24hPrice: z.number().nullable(),
  lastLowPrice: z.number().nullable(),
  buyFromTrader: z.array(z.object({ priceRUB: z.number() })),
});

/** Upstream's price, or `null` for none: nothing costs 0. */
const priceOrNull = (price: number | null | undefined): number | null =>
  price != null && price > 0 ? price : null;

interface Ingredient {
  readonly shortName: string;
  /** The cheaper of its trader offers and its flea price, or `null` with neither. */
  readonly valueRUB: number | null;
}

/** Look up what a barter or craft takes. `at` names the trade that asks. */
function ingredientReader(items: Readonly<Record<string, unknown>>, fail: Fail) {
  const readOne = once((id): Ingredient | null => {
    const raw = items[id];
    const item = read(ingredientSchema, raw, `items/${id}`, fail);
    if (item === null) return null;
    checkItemNames(item, fail);
    // The day's average, where the live prices use the lowest listing: this price stands for a
    // whole release, so one cheap listing must not set it.
    const flea = item.types.includes("noFlea")
      ? null
      : (priceOrNull(item.avg24hPrice) ?? priceOrNull(item.lastLowPrice));
    const prices = [...item.buyFromTrader.map((offer) => priceOrNull(offer.priceRUB)), flea].filter(
      (price) => price !== null,
    );
    return {
      shortName: item.shortName,
      valueRUB: prices.length === 0 ? null : Math.min(...prices),
    };
  });
  return (id: string, at: string): Ingredient | null => {
    if (items[id] !== undefined) return readOne(id);
    fail(`${at}: required item ${id} is not in the items document`);
    return null;
  };
}

/** "", "3x ", or "about 25 " for a fraction, which upstream gives for coins paid per round. */
function amount(count: number): string {
  if (count === 1) return "";
  return Number.isInteger(count) ? `${count}x ` : `about ${Math.max(1, Math.round(count))} `;
}

/** What a trade for `gives` rounds takes, and what that comes to per round. */
function tradeCost(
  required: readonly BarterItem[],
  gives: number,
  ingredient: (id: string) => Ingredient | null,
): Pick<AmmoSource, "gives" | "needs" | "priceRUB"> {
  let total: number | null = 0;
  const needs: string[] = [];
  for (const { item, count } of required) {
    const found = ingredient(item);
    if (found === null) continue; // reported, and fails the build
    needs.push(`${amount(count)}${found.shortName}`);
    total = total === null || found.valueRUB === null ? null : total + found.valueRUB * count;
  }
  return {
    gives,
    needs: needs.join(", "),
    priceRUB: total === null ? null : Math.round(total / gives),
  };
}

/** How to get each round: its trader offers, then barters, then crafts. */
export function sourceReader(
  docs: AmmoDocuments,
  isRound: (id: string) => boolean,
  fail: Fail,
): { sourcesOf: (id: string) => AmmoSource[]; toolCount: number } {
  const items = docs.items.items;
  const traders = readTraders(docs.traders, fail);
  const taskById = readTasks(
    docs.tasks.tasks,
    new Map(traders.map((t) => [t.id, t.normalizedName])),
    fail,
  );
  const questOf = (id: string | null): AmmoSource["quest"] => {
    const task = id === null ? undefined : taskById.get(id);
    // Undefined for an id that leads nowhere too, which is reported and fails the build.
    if (task === undefined) return null;
    const { name, normalizedName } = task;
    if (name === "") fail(`tasks/${id}: name is empty`);
    if (normalizedName === "") fail(`tasks/${id}: normalizedName is empty`);
    return { id: id!, name, normalizedName };
  };
  const ingredient = ingredientReader(items, fail);
  // An id that is not a string cannot be told apart, so its record is read and reported.
  const makesRound = (id: unknown) => typeof id !== "string" || isRound(id);

  const stationName = once((id) => {
    const at = `hideout/${id}`;
    const station = read(stationSchema, docs.hideout[id], at, fail);
    if (station !== null && /^hideout_area_\d+_name$/.test(station.name)) {
      fail(untranslated(at, "name"));
    }
    return station?.name ?? "";
  });
  const craftsByRound = new Map<string, AmmoSource[]>();
  let toolCount = 0;
  for (const [index, raw] of docs.crafts.entries()) {
    if (!makesRound((raw as { productItem?: { item?: unknown } } | null)?.productItem?.item)) {
      continue;
    }
    const craft = read(craftSchema, raw, `crafts[${index}]`, fail);
    if (craft === null) continue;
    const at = `crafts/${craft.id}`;
    const quest = craft.taskUnlock ?? null;
    if (quest !== null && !taskById.has(quest)) {
      fail(`${at}: taskUnlock ${quest} is not in the tasks document`);
    }
    if (docs.hideout[craft.station] === undefined) {
      fail(`${at}: station ${craft.station} is not in the hideout document`);
      continue;
    }
    const used = craft.requiredItems.filter((r) => r.attributes.tool !== true);
    toolCount += craft.requiredItems.length - used.length;
    const { item: made, count: gives } = craft.productItem;
    const source: AmmoSource = {
      kind: "craft",
      seller: stationName(craft.station),
      level: craft.level,
      quest: questOf(quest),
      ...tradeCost(used, gives, (id) => ingredient(id, at)),
    };
    craftsByRound.set(made, [...(craftsByRound.get(made) ?? []), source]);
  }

  const collect = createOfferCollector(
    {
      items: {}, // only read for presets, and nothing sells a round as one
      traders,
      tasks: [...taskById.values()],
      barters: readBarters(docs.barters, makesRound, fail),
    },
    fail,
  );
  const sourcesOf = (id: string): AmmoSource[] => {
    const { table, conflicts } = extractPrices((key) => items[key], [id]);
    for (const key of conflicts) fail(`prices: trader offers under key ${key} disagree on price`);
    const listed = new Set<string>();
    const offers = collect(items[id]).flatMap((offer): AmmoSource[] => {
      if (offer.kind === "flea") return [];
      const { normalizedName, minTraderLevel, taskUnlock } = offer.vendor;
      if (minTraderLevel === null) return []; // reported, and fails the build
      const from = {
        kind: offer.kind,
        seller: normalizedName,
        level: minTraderLevel,
        quest: questOf(taskUnlock === null ? null : taskUnlock.id),
      };
      if (offer.kind === "cash") {
        // Upstream sends some offers twice. The key tells any two others apart.
        if (listed.has(offer.priceKey)) return [];
        listed.add(offer.priceKey);
        const priceRUB = priceOrNull(table.trader[offer.priceKey]);
        return [{ ...from, priceRUB, gives: 1, needs: null }];
      }
      const { barterId, offeredCount, requiredItems } = offer.vendor;
      const required = requiredItems.map((r) => ({ ...r, item: r.itemId }));
      return [
        {
          ...from,
          ...tradeCost(required, offeredCount, (key) => ingredient(key, `barters/${barterId}`)),
        },
      ];
    });
    return [...offers, ...(craftsByRound.get(id) ?? [])];
  };
  return { sourcesOf, toolCount };
}
