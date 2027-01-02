import { once, read, type AmmoDocuments } from "../ammo-data/read.js";
import { extractPrices } from "../prices/table.js";
import { createOfferCollector } from "../queries/shared/buy-for.js";
import type { Quest } from "../quest-data/types.js";
import { checkItemNames, readTasks, readTraders, type Fail } from "../snapshot/records.js";
import { hideoutItemSchema } from "./read.js";
import type { HideoutItem } from "./types.js";

/** The flea market opens at this level, whatever an item asks for. */
const FLEA_LEVEL = 15;

/** The quest data's quests, whose names tell ones that share a name apart. */
export type QuestNames = readonly Pick<Quest, "slug" | "name">[];

/** Follows every item, trader and quest the hideout names, and collects what it finds. */
export function nameReader(docs: AmmoDocuments, questNames: QuestNames, fail: Fail) {
  const items: Record<string, HideoutItem> = {};
  const traders: Record<string, string> = {};
  const quests: Record<string, string> = {};
  const raws = docs.items.items;
  const allTraders = readTraders(docs.traders, fail);
  const traderById = new Map(allTraders.map((t) => [t.id, t]));
  const nameBySlug = new Map(allTraders.map((t) => [t.normalizedName, t.name]));
  const questName = new Map(questNames.map(({ slug, name }) => [slug, name]));
  const taskById = readTasks(
    docs.tasks.tasks,
    new Map(allTraders.map((t) => [t.id, t.normalizedName])),
    fail,
  );
  const offersOf = createOfferCollector(
    {
      items: {}, // only read for presets, and the hideout asks for none by its base gun
      traders: allTraders,
      tasks: [...taskById.values()],
      barters: [],
    },
    fail,
  );

  /** Hold a trader's name, and give back the slug it goes by. */
  const hold = (slug: string): string => {
    traders[slug] = nameBySlug.get(slug)!;
    return slug;
  };
  const trader = (id: string, at: string): string => {
    const found = traderById.get(id);
    if (found !== undefined) return hold(found.normalizedName);
    fail(`${at}: trader ${id} is not in the traders document`);
    return "";
  };

  const quest = (id: string | null | undefined, at: string): string | null => {
    if (id == null) return null;
    const task = taskById.get(id);
    if (task === undefined) {
      fail(`${at}: taskUnlock ${id} is not in the tasks document`);
      return null;
    }
    const { normalizedName: slug } = task;
    const name = questName.get(slug);
    if (name === undefined) fail(`${at}: quest ${slug} is not in the quest data`);
    else quests[slug] = name;
    return slug;
  };

  const readItem = once((id): void => {
    const at = `items/${id}`;
    const item = read(hideoutItemSchema, raws[id], at, fail);
    if (item === null) return;
    checkItemNames(item, fail);
    for (const key of extractPrices((key) => raws[key], [id]).conflicts) {
      fail(`prices: trader offers under key ${key} disagree on price`);
    }
    // Upstream sends some offers twice. The key tells any two others apart.
    const offers = new Map<string, HideoutItem["offers"][number]>();
    for (const offer of offersOf(raws[id])) {
      if (offer.kind !== "cash") continue;
      const { normalizedName, minTraderLevel, taskUnlock } = offer.vendor;
      if (minTraderLevel === null) continue; // reported, and fails the build
      offers.set(offer.priceKey, {
        trader: hold(normalizedName),
        level: minTraderLevel,
        quest: quest(taskUnlock?.id, at),
        priceKey: offer.priceKey,
      });
    }
    let sell: HideoutItem["sell"] = null;
    for (const { trader: buyer, priceRUB } of item.sellToTrader) {
      if (!traderById.has(buyer)) trader(buyer, at);
      if (priceRUB > (sell?.priceRUB ?? 0)) sell = { trader: buyer, priceRUB };
    }
    items[id] = {
      // Upstream names a whole gun by its preset: "... assault rifle Default".
      name: item.name.replace(/ Default$/, ""),
      shortName: item.shortName.replace(/ Default$/, ""),
      wiki: item.wikiLink?.startsWith("https://") ? item.wikiLink : "",
      basePrice: item.basePrice,
      fleaLevel: item.types.includes("noFlea")
        ? null
        : Math.max(FLEA_LEVEL, item.minLevelForFlea ?? 0),
      sell: sell && { ...sell, trader: trader(sell.trader, at) },
      offers: [...offers.values()],
    };
  });

  return {
    items,
    traders,
    quests,
    trader,
    quest,
    /** The id of an item, which is then held. */
    item: (id: string, at: string): string => {
      if (raws[id] === undefined) fail(`${at}: item ${id} is not in the items document`);
      else readItem(id);
      return id;
    },
  };
}
export type Names = ReturnType<typeof nameReader>;
