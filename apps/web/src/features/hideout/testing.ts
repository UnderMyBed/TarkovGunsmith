import {
  itemKey,
  type HideoutCraft,
  type HideoutData,
  type HideoutItem,
  type HideoutLevel,
  type HideoutLog,
  type HideoutStation,
  type ItemPriceTuple,
  type PlayerProfile,
  type PriceGate,
  type PriceTable,
} from "@tarkov/data";
import { profileAt } from "../../test/ammo.js";
import { hideoutBook, upgradeKey, type HideoutBook, type Upgrade } from "./book.js";
import { hideoutView, type HideoutView } from "./needs.js";
import { NO_QUEST_NEEDS, type QuestNeeds } from "./quest-needs.js";
import { CRAFTS, ITEMS, STATIONS } from "./testing-data.js";

const rows = (table: string) => table.trim().split("\n");
const list = (text = "") => (text === "" ? [] : text.split(", "));
const numberOrNull = (text = "-") => (text === "-" ? null : Number(text));

/** "5 Car battery*" and "vents 3" in their two parts. */
function counted(text: string): { count: number; name: string } {
  const [, count, name] = /^(\d+) (.+?)[*^]?$/.exec(text) ?? [];
  if (name === undefined) throw new Error(`no count in ${text}`);
  return { count: Number(count), name };
}
function levelled(text: string): { name: string; level: number } {
  const [, name, level] = /^(.+) (\d+)$/.exec(text) ?? [];
  if (name === undefined) throw new Error(`no level in ${text}`);
  return { name, level: Number(level) };
}

const ids = new Map(rows(ITEMS).map((row) => [row.split("|")[1], row.split("|")[0]!]));

/** The id of the item of that name. */
export function itemId(name: string): string {
  const id = ids.get(name);
  if (id === undefined) throw new Error(`no item is called ${name}`);
  return id;
}

const flea: Record<string, ItemPriceTuple> = {};
const trader: Record<string, number> = {};
const items: Record<string, HideoutItem> = {};
for (const row of rows(ITEMS)) {
  const [id = "", name = "", low, offers, base, fleaLevel, sell = "-", sold] = row.split("|");
  flea[id] = [numberOrNull(low), null, numberOrNull(offers)];
  const best = sell === "-" ? null : levelled(sell);
  items[id] = {
    name,
    shortName: name,
    wiki: `https://example.test/${id}`,
    basePrice: Number(base),
    fleaLevel: numberOrNull(fleaLevel),
    sell: best && { trader: best.name, priceRUB: best.level },
    offers: list(sold).map((offer) => {
      const [seller = "", level, price, quest = null] = offer.split(" ");
      const priceKey = `${id}|${seller}|${level}|${quest ?? ""}`;
      trader[priceKey] = Number(price);
      return { trader: seller, level: Number(level), quest, priceKey };
    }),
  };
}

/** The prices of the day the tables were taken. */
export const PRICES: PriceTable = { items: flea, trader };

const stations: (HideoutStation & { readonly levels: HideoutLevel[] })[] = [];
for (const row of rows(STATIONS)) {
  const [slug = "", name, stationId = ""] = row.split("=");
  if (name !== undefined) {
    stations.push({ id: stationId, slug, name, picture: "", levels: [] });
    continue;
  }
  const { slug: of, levels } = stations.at(-1)!;
  const [seconds, needs, before, traders, skills, gives] = row.split("|");
  const id = upgradeKey(of, levels.length + 1);
  const all = list(needs).map((text) => {
    const { count, name: item } = counted(text);
    return { id: `${id} ${item}`, item: itemId(item), count, foundInRaid: text.endsWith("*") };
  });
  const isCash = ({ item }: { item: string }) =>
    ["Roubles", "Dollars", "Euros"].includes(items[item]!.name);
  levels.push({
    id,
    seconds: Number(seconds),
    items: all.filter((need) => !isCash(need)),
    cash: all.filter(isCash).map(({ item, count }) => ({ item, count })),
    stations: list(before).map((text) => {
      const { name: station, level } = levelled(text);
      return { station, level };
    }),
    traders: list(traders).map((text) => {
      const { name: seller, level } = levelled(text);
      return { trader: seller, level };
    }),
    skills: list(skills).map(levelled),
    gives: list(gives),
  });
}

const crafts = rows(CRAFTS).map((row): HideoutCraft => {
  const [id = "", at = "", seconds, product = "", parts, quest = null] = row.split("|");
  const { name: station, level } = levelled(at);
  const makes = counted(product);
  return {
    id,
    station,
    level,
    seconds: Number(seconds),
    makes: { item: itemId(makes.name), count: makes.count },
    parts: list(parts).map((text) => {
      const { count, name } = counted(text);
      return { item: itemId(name), count, tool: text.endsWith("^") };
    }),
    questItem: quest === "quest item",
    quest: quest === "quest item" ? null : quest,
  };
});

/** Every station, some crafts, and the items they name. */
export const DATA: HideoutData = {
  schema: 1,
  source: "fixtures",
  dataAsOf: "2026-12-30T00:00:00.000Z",
  stations,
  crafts,
  items,
  traders: {
    prapor: "Prapor",
    therapist: "Therapist",
    skier: "Skier",
    peacekeeper: "Peacekeeper",
    mechanic: "Mechanic",
    ragman: "Ragman",
    jaeger: "Jaeger",
    ref: "Ref",
  },
  quests: {
    "car-repair": "Car Repair",
    "hobby-club": "Hobby Club",
    "informed-means-armed": "Informed Means Armed",
  },
};

export const BOOK = hideoutBook(DATA);

/** The design's player: level 26, every trader at LL2, none of the quests that open things done. */
export const DESIGN_GATE: PlayerProfile = {
  ...profileAt(2),
  mode: "advanced",
  level: 26,
  flea: true,
  completedQuests: [],
};

const two = ["generator", "workbench", "medstation", "nutrition-unit", "lavatory", "stash"];
two.push("water-collector", "vents", "security", "heating", "illumination", "rest-space");

/** The same player's stations. */
export const DESIGN_LEVELS: HideoutLog["levels"] = {
  ...Object.fromEntries(two.map((slug) => [slug, 2])),
  "intelligence-center": 1,
  "shooting-range": 1,
  "defective-wall": 3,
};

/** A log's counts, from "5 Bolts" and "2 Capacitors*" for ones found in raid. */
export const counts = (...texts: string[]): HideoutLog["items"] =>
  Object.fromEntries(
    texts.map((text) => {
      const { count, name } = counted(text);
      return [itemKey(itemId(name), text.endsWith("*")), count];
    }),
  );

export const logOf = (
  levels: HideoutLog["levels"] = {},
  items: HideoutLog["items"] = {},
): HideoutLog => ({ version: 1, levels, items });

/** What the same player has put aside. */
export const DESIGN_LOG = logOf(
  DESIGN_LEVELS,
  counts(
    ...["2 Electric motor*", "3 CPU fan", "4 CPU fan*", "7 Bolts", "5 Screw nuts"],
    ...["6 Pack of screws", "3 Metal spare parts", "4 Light bulb", "2 Light bulb*"],
    ...["13 Bundle of wires", "2 Corrugated hose", "5 Capacitors", "2 Capacitors*"],
    ...["4 GreenBat lithium battery", "1 Fierce Blow sledgehammer", "1 Phase control relay"],
    ...["2 Military cable", "5 Energy-saving lamp", "1 Tech manual", "2 Gas mask air filter*"],
    ...["3 Golden neck chain*", "1 Car battery*", "4 Spark plug", "6 Pack of nails"],
    ...["6 Power cord", "1 Electric drill*", "1 Pliers Elite*", "2 Pressure gauge*"],
    ...["1 Toolset*"],
  ),
);

/** The design's player's view, but for what `over` says. */
export const see = (
  over: {
    book?: HideoutBook;
    log?: HideoutLog;
    gate?: PriceGate;
    prices?: PriceTable | null;
    questNeeds?: QuestNeeds;
  } = {},
): HideoutView =>
  hideoutView({
    book: BOOK,
    log: DESIGN_LOG,
    gate: DESIGN_GATE,
    prices: PRICES,
    questNeeds: NO_QUEST_NEEDS,
    ...over,
  });

/** The upgrade named as the page names it: "Vents 3". */
export function upgrade(name: string, book: HideoutBook = BOOK): Upgrade {
  const { name: station, level } = levelled(name);
  const slug = book.data.stations.find((one) => one.name === station)?.slug ?? "";
  const found = book.upgrades.get(upgradeKey(slug, level));
  if (found === undefined) throw new Error(`no upgrade is called ${name}`);
  return found;
}

/** The first craft that makes the item of that name. */
export function craft(name: string): HideoutCraft {
  const found = BOOK.makers.get(itemId(name))?.[0];
  if (found === undefined) throw new Error(`no craft makes ${name}`);
  return found;
}
