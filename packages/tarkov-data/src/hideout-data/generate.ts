import { read, stationNames, type AmmoDocuments } from "../ammo-data/read.js";
import { newestUpdated } from "../prices/table.js";
import {
  checkDocuments,
  collectProblems,
  CURRENCIES,
  floorProblems,
  isRecord,
  type Fail,
} from "../snapshot/records.js";
import type { SnapshotSource } from "../snapshot/types.js";
import { HIDEOUT_FLOORS } from "./limits.js";
import { nameReader, type Names, type QuestNames } from "./names.js";
import { hideoutCraftSchema, stationRecordSchema, type RawLevel, type RawStation } from "./read.js";
import { STATION } from "./stations.js";
import {
  HIDEOUT_DATA_SCHEMA,
  type HideoutCraft,
  type HideoutData,
  type HideoutLevel,
  type HideoutStation,
} from "./types.js";
import { bonusText, skillText } from "./wording.js";

/** The stations in the order the page lists them. One not named here goes last. */
const ORDER: readonly string[] = [
  ...["generator", "workbench", "medstation", "nutrition-unit", "lavatory", "water-collector"],
  ...["vents", "security", "heating", "illumination", "rest-space", STATION.stash],
  ...[
    STATION.intelligenceCenter,
    "shooting-range",
    STATION.defectiveWall,
    "gym",
    "library",
    "scav-case",
  ],
  ...[STATION.bitcoinFarm, "air-filtering-unit", "booze-generator", "solar-power", "hall-of-fame"],
  ...["weapon-rack", "gear-rack", "cultist-circle", STATION.christmasTree],
];
const place = (slug: string): number => (ORDER.includes(slug) ? ORDER.indexOf(slug) : ORDER.length);

/** Stations whose crafts are left out: one runs by itself, and one is there for the holidays. */
const WITHOUT_CRAFTS: ReadonlySet<string> = new Set([STATION.bitcoinFarm, STATION.christmasTree]);

/** A station's slug, whether or not the rest of it can be read. */
const slugOf = (raw: unknown): unknown => (isRecord(raw) ? raw["normalizedName"] : undefined);

type Stations = ReadonlyMap<string, RawStation>;

/** Every station that can be read, by id. Slugs, and the ids TarkovTracker uses, are unique. */
function readStations(docs: AmmoDocuments, fail: Fail): Stations {
  const raws = new Map<string, RawStation>();
  const used = new Set<string>();
  const unique = (id: string, at: string) => {
    if (used.has(id)) fail(`${at}: id ${id} is used twice`);
    used.add(id);
  };
  for (const [id, raw] of Object.entries(docs.hideout)) {
    const at = `hideout/${id}`;
    const station = read(stationRecordSchema, raw, at, fail);
    if (station === null) continue;
    const { normalizedName: slug, levels } = station;
    if ([...raws.values()].some((other) => other.normalizedName === slug)) {
      fail(`${at}: another station shares its slug`);
    }
    if (levels.some(({ level }, index) => level !== index + 1)) {
      const found = levels.map(({ level }) => level).join(", ");
      fail(`${at}: levels ${found}, expected 1 to ${levels.length}`);
    }
    for (const level of levels) {
      unique(level.id, at);
      for (const need of level.itemRequirements) unique(need.id, `hideout/${level.id}`);
    }
    raws.set(id, station);
  }
  const slugs = new Set(Object.values(docs.hideout).map(slugOf));
  for (const slug of Object.values(STATION)) {
    if (!slugs.has(slug)) fail(`hideout: no station has the slug ${slug}`);
  }
  return raws;
}

/** The slug of a station that has the level asked for. */
function stationAt(docs: AmmoDocuments, stations: Stations, fail: Fail) {
  return (id: string, level: number, at: string): string => {
    const station = stations.get(id);
    if (station === undefined) {
      // One that could not be read is reported already.
      if (docs.hideout[id] === undefined) {
        fail(`${at}: station ${id} is not in the hideout document`);
      }
      return "";
    }
    const { normalizedName: slug, levels } = station;
    if (level < 1 || level > levels.length) fail(`${at}: ${slug} has no level ${level}`);
    return slug;
  };
}
type StationAt = ReturnType<typeof stationAt>;

function readLevel(
  raw: RawLevel,
  station: RawStation,
  names: Names,
  slugAt: StationAt,
  warn: (text: string) => void,
): HideoutLevel {
  const at = `hideout/${raw.id}`;
  const needs = raw.itemRequirements.map(({ id, item, count, attributes }) => ({
    id,
    item: names.item(item, at),
    count,
    foundInRaid: attributes.foundInRaid,
  }));
  return {
    id: raw.id,
    seconds: raw.constructionTime,
    items: needs.filter(({ item }) => CURRENCIES[item] === undefined),
    cash: needs.flatMap(({ item, count }) =>
      CURRENCIES[item] === undefined ? [] : [{ item, count }],
    ),
    stations: raw.stationLevelRequirements
      .filter((need) => need.station !== station.id)
      .map(({ station: id, level }) => ({ station: slugAt(id, level, at), level })),
    traders: raw.traderRequirements.map(({ trader, value }) => ({
      trader: names.trader(trader, at),
      level: value,
    })),
    skills: raw.skillRequirements.map(({ skill, level }) => ({ name: skillText(skill), level })),
    gives: raw.bonuses.flatMap((bonus) => {
      const text = bonusText(bonus, station.normalizedName);
      if (text === "") warn(`${at}: no words for bonus ${bonus.type}`);
      return text ? [text] : [];
    }),
  };
}

/** Every craft the page lists, in upstream's order. */
function readCrafts(
  docs: AmmoDocuments,
  names: Names,
  slugAt: StationAt,
  fail: Fail,
): HideoutCraft[] {
  return docs.crafts.flatMap((raw, index): HideoutCraft[] => {
    const craft = read(hideoutCraftSchema, raw, `crafts[${index}]`, fail);
    if (craft === null) return [];
    const at = `crafts/${craft.id}`;
    const station = slugAt(craft.station, craft.level, at);
    if (craft.gameEditions.length > 0 || WITHOUT_CRAFTS.has(station)) return [];
    if (craft.requiredItems.length === 0) fail(`${at}: takes nothing`);
    return [
      {
        id: craft.id,
        station,
        level: craft.level,
        seconds: craft.duration,
        makes: {
          item: names.item(craft.productItem.item, at),
          count: craft.productItem.count,
        },
        parts: craft.requiredItems.map(({ item, count, attributes }) => ({
          item: names.item(item, at),
          count,
          // `functional` is another mark: a gun that has to work, and is used up.
          tool: attributes.tool === true,
        })),
        questItem: craft.requiredQuestItems.length > 0,
        quest: names.quest(craft.taskUnlock, at),
      },
    ];
  });
}

/**
 * Build the Hideout page's data from the upstream documents, which are the ammo data's. `quests` are
 * the quest data's, so that both pages call a quest the same.
 *
 * Strict like the other game data: every station, level and craft must parse, and every id they
 * name must resolve. Problems are collected into one `SnapshotDriftError`. Built from `upstream`,
 * it must also meet {@link HIDEOUT_FLOORS}. A bonus without words only goes to `warn`.
 */
export function buildHideoutData(
  docs: AmmoDocuments,
  quests: QuestNames,
  source: SnapshotSource,
  warn: (text: string) => void = () => undefined,
): HideoutData {
  const { fail, throwIfProblems } = collectProblems();
  checkDocuments(docs, fail);
  if (!Array.isArray(docs.crafts)) fail("crafts: expected an array");
  if (!isRecord(docs.hideout)) fail("hideout: expected an id-keyed object");
  throwIfProblems();

  const dataAsOf = newestUpdated(docs.items.items);
  if (dataAsOf === null) fail("items: no item carries an `updated` timestamp");

  const raws = readStations(docs, fail);
  const stationName = stationNames(docs.hideout, fail);
  const slugAt = stationAt(docs, raws, fail);
  const names = nameReader(docs, quests, fail);
  for (const id of Object.keys(CURRENCIES)) names.item(id, "money");

  const stations = [...raws.values()]
    .sort((a, b) => place(a.normalizedName) - place(b.normalizedName))
    .map((raw): HideoutStation => ({
      id: raw.id,
      slug: raw.normalizedName,
      name: stationName(raw.id),
      picture: raw.imageLink,
      levels: raw.levels.map((level) => readLevel(level, raw, names, slugAt, warn)),
    }));
  const crafts = readCrafts(docs, names, slugAt, fail);
  const { items, traders } = names;
  if (source === "upstream") {
    floorProblems(hideoutCounts({ stations, crafts, items }), HIDEOUT_FLOORS).forEach(fail);
  }
  throwIfProblems();

  return {
    schema: HIDEOUT_DATA_SCHEMA,
    source,
    dataAsOf: dataAsOf!, // null has already failed the build above
    stations,
    crafts,
    items,
    traders,
    quests: names.quests,
  };
}

/** What {@link HIDEOUT_FLOORS} holds an upstream build to. */
export function hideoutCounts({
  stations,
  crafts,
  items: byId,
}: Pick<HideoutData, "stations" | "crafts" | "items">) {
  const levels = stations.flatMap((station) => station.levels);
  const needs = levels.flatMap((level) => level.items);
  const items = Object.values(byId);
  const offers = items.flatMap((item) => item.offers);
  return {
    stations: stations.length,
    levels: levels.length,
    needs: needs.length,
    foundInRaid: needs.filter((need) => need.foundInRaid).length,
    cash: levels.flatMap((level) => level.cash).length,
    stationNeeds: levels.flatMap((level) => level.stations).length,
    traderNeeds: levels.flatMap((level) => level.traders).length,
    skillNeeds: levels.flatMap((level) => level.skills).length,
    gives: levels.flatMap((level) => level.gives).length,
    crafts: crafts.length,
    craftTools: crafts.flatMap((craft) => craft.parts).filter((part) => part.tool).length,
    questCrafts: crafts.filter((craft) => craft.quest !== null).length,
    questItemCrafts: crafts.filter((craft) => craft.questItem).length,
    items: items.length,
    wikiLinks: items.filter((item) => item.wiki !== "").length,
    offers: offers.length,
    questOffers: offers.filter((offer) => offer.quest !== null).length,
    sells: items.filter((item) => item.sell !== null).length,
    worth: items.filter((item) => item.basePrice > 0).length,
    onFlea: items.filter((item) => item.fleaLevel !== null).length,
    lateOnFlea: items.filter((item) => (item.fleaLevel ?? 0) > 15).length,
    neverOnFlea: items.filter((item) => item.fleaLevel === null).length,
  };
}
