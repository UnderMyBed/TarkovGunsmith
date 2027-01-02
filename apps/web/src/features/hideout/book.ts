import {
  itemKey,
  type HideoutCraft,
  type HideoutData,
  type HideoutLevel,
  type HideoutStation,
} from "@tarkov/data";

/** A number of one item, those found in raid apart from the rest. */
export interface ItemCount {
  /** What the hideout log counts it under. */
  readonly key: string;
  readonly item: string;
  readonly foundInRaid: boolean;
  readonly count: number;
}

/** One level of a station, to build. There is one object for each, so they can be compared. */
export interface Upgrade {
  /** "vents 3". To keep a chosen one by, and to find it again with `book.upgrades`. */
  readonly key: string;
  readonly station: HideoutStation;
  readonly level: number;
  readonly data: HideoutLevel;
  /** What it uses up, money aside. Each key once. */
  readonly items: readonly ItemCount[];
}

/** The hideout data with the lookups the page's rules need. Made once per file. */
export interface HideoutBook {
  readonly data: HideoutData;
  readonly stations: ReadonlyMap<string, HideoutStation>;
  /** Every level of every station by key, in the page's order. */
  readonly upgrades: ReadonlyMap<string, Upgrade>;
  /** By upgrade: the ones of other stations that need it. */
  readonly leadsTo: ReadonlyMap<string, readonly Upgrade[]>;
  /** By item: the crafts that make it. */
  readonly makers: ReadonlyMap<string, readonly HideoutCraft[]>;
  /** Where a station comes in the page's order. */
  readonly rank: ReadonlyMap<string, number>;
}

const EVENT_STATION = "christmas-tree";

/** Whether a station can only be built during an event, so that it counts towards nothing. */
export const isEventStation = ({ slug }: HideoutStation): boolean => slug === EVENT_STATION;

export const upgradeKey = (slug: string, level: number): string => `${slug} ${level}`;

/** "Vents 3". */
export const upgradeName = ({ station, level }: Upgrade): string => `${station.name} ${level}`;

/** The same items on one line each, in the order they first come. */
export function addUp(counts: Iterable<ItemCount>): ItemCount[] {
  const found = new Map<string, ItemCount>();
  for (const one of counts) {
    const count = one.count + (found.get(one.key)?.count ?? 0);
    found.set(one.key, { ...one, count });
  }
  return [...found.values()];
}

const upgradesOf = (station: HideoutStation): Upgrade[] =>
  station.levels.map((data, index) => ({
    key: upgradeKey(station.slug, index + 1),
    station,
    level: index + 1,
    data,
    items: addUp(
      data.items.map(({ item, count, foundInRaid }) => ({
        key: itemKey(item, foundInRaid),
        item,
        foundInRaid,
        count,
      })),
    ),
  }));

function grouped<T>(all: Iterable<T>, keysOf: (one: T) => readonly string[]): Map<string, T[]> {
  const found = new Map<string, T[]>();
  for (const one of all) {
    for (const key of keysOf(one)) found.set(key, [...(found.get(key) ?? []), one]);
  }
  return found;
}

export function hideoutBook(data: HideoutData): HideoutBook {
  const upgrades = new Map(
    data.stations.flatMap(upgradesOf).map((upgrade) => [upgrade.key, upgrade]),
  );
  return {
    data,
    stations: new Map(data.stations.map((station) => [station.slug, station])),
    upgrades,
    leadsTo: grouped(upgrades.values(), (upgrade) =>
      upgrade.data.stations.map(({ station, level }) => upgradeKey(station, level)),
    ),
    makers: grouped(data.crafts, (craft) => [craft.makes.item]),
    rank: new Map(data.stations.map(({ slug }, index) => [slug, index])),
  };
}

export const stationName = ({ stations }: HideoutBook, slug: string): string =>
  stations.get(slug)?.name ?? slug;

export const traderName = ({ data }: HideoutBook, slug: string): string =>
  data.traders[slug] ?? slug;
