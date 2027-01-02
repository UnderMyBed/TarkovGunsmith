import { STATION } from "../hideout-data/stations.js";
import type { HideoutStation } from "../hideout-data/types.js";

type Levels = Readonly<Record<string, number>>;

export interface LevelChange {
  /** With the stations the data doesn't have as they were. One not built has no entry. */
  readonly levels: Record<string, number>;
  /** Slugs of the other stations that changed, in station order. */
  readonly changed: readonly string[];
}

/** Every player has the stash at level 1. */
const lowest = (slug: string) => (slug === STATION.stash ? 1 : 0);

/** The level a station is at: 0 when it isn't built, and the last when more than that is stored. */
export function stationLevel(station: HideoutStation, levels: Levels): number {
  const { slug, levels: all } = station;
  return Math.min(all.length, Math.max(lowest(slug), levels[slug] ?? 0));
}

/** Puts stations at a level, and says which others that changed. */
function withLevels(
  stations: readonly HideoutStation[],
  levels: Levels,
  next: ReadonlyMap<string, number>,
  slug: string,
): LevelChange {
  const result = { ...levels };
  const changed: string[] = [];
  for (const station of stations) {
    const level = next.get(station.slug);
    if (level === undefined || level === stationLevel(station, levels)) continue;
    if (level === 0) delete result[station.slug];
    else result[station.slug] = level;
    if (station.slug !== slug) changed.push(station.slug);
  }
  return { levels: result, changed };
}

/**
 * Raises a station to `level`, with everything that level and the ones before it need, and what
 * those need in turn. It lowers nothing. Given the level a station already has, it only raises what
 * is missing for it.
 */
export function raiseStation(
  stations: readonly HideoutStation[],
  levels: Levels,
  slug: string,
  level: number,
): LevelChange {
  const bySlug = new Map(stations.map((station) => [station.slug, station]));
  const next = new Map<string, number>();
  /** How far each station's needs have been followed, which is also what ends a circle of them. */
  const followed = new Map<string, number>();
  const reach = (to: string, wanted: number) => {
    const station = bySlug.get(to);
    if (station === undefined) return;
    const target = Math.min(wanted, station.levels.length);
    next.set(to, Math.max(target, next.get(to) ?? stationLevel(station, levels)));
    const from = followed.get(to) ?? 0;
    if (target <= from) return;
    followed.set(to, target);
    for (const need of station.levels.slice(from, target).flatMap((l) => l.stations)) {
      reach(need.station, need.level);
    }
  };
  reach(slug, level);
  return withLevels(stations, levels, next, slug);
}

/**
 * The stored levels with everything they need, as the game must have it: what is stored can be
 * edited by hand, or older than what a station needs now.
 */
export const possibleLevels = (stations: readonly HideoutStation[], levels: Levels): Levels =>
  stations.reduce<Levels>(
    (all, station) => raiseStation(stations, all, station.slug, stationLevel(station, all)).levels,
    levels,
  );

/**
 * Lowers a station to `level`, and every station that needs more of it than is left to the last
 * level that doesn't, and so on. It raises nothing, and the stash stays at 1.
 */
export function lowerStation(
  stations: readonly HideoutStation[],
  levels: Levels,
  slug: string,
  level: number,
): LevelChange {
  const next = new Map<string, number>();
  const lowered: string[] = [];
  const lower = (station: HideoutStation, to: number) => {
    const target = Math.max(to, lowest(station.slug));
    if (target >= (next.get(station.slug) ?? stationLevel(station, levels))) return;
    next.set(station.slug, target);
    lowered.push(station.slug);
  };
  for (const station of stations) if (station.slug === slug) lower(station, level);
  // Ends because every station put on the list again is lower than before.
  for (let low = lowered.shift(); low !== undefined; low = lowered.shift()) {
    const left = next.get(low)!;
    for (const station of stations) {
      const lost = station.levels.findIndex((l) =>
        l.stations.some((need) => need.station === low && need.level > left),
      );
      if (lost !== -1) lower(station, lost);
    }
  }
  return withLevels(stations, levels, next, slug);
}
