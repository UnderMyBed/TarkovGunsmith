import type { HideoutStation } from "../hideout-data/types.js";
import { raiseStation, stationLevel } from "../hideout-log/levels.js";
import { ITEM_COUNT_CAP, itemKey, type HideoutLog } from "../hideout-log/log.js";
import type { RawProgression } from "./types.js";

/** The hideout of a TarkovTracker progression in this site's terms. */
export interface ImportedHideout {
  /** What it was read against. */
  readonly stations: readonly HideoutStation[];
  /** By slug. The level every player's stash starts at is left out. */
  readonly levels: Readonly<Record<string, number>>;
  /** How many there are of what an upgrade uses up, by `HideoutNeed.id`. */
  readonly parts: Readonly<Record<string, number>>;
}

/** Whether a progression has anything of a hideout. */
export const hasHideout = ({
  hideoutModulesProgress,
  hideoutPartsProgress,
}: RawProgression): boolean =>
  hideoutModulesProgress.some((m) => m.complete) ||
  hideoutPartsProgress.some((p) => p.complete || (p.count ?? 0) > 0);

/** Reads a progression's hideout against the stations we know. What we don't know is skipped. */
export function mapHideout(
  raw: RawProgression,
  stations: readonly HideoutStation[],
): ImportedHideout {
  const built = new Set(raw.hideoutModulesProgress.filter((m) => m.complete).map((m) => m.id));
  const progress = new Map(raw.hideoutPartsProgress.map((p) => [p.id, p]));
  const levels: Record<string, number> = {};
  const parts: Record<string, number> = {};
  for (const station of stations) {
    const level = Math.max(0, ...station.levels.map((l, i) => (built.has(l.id) ? i + 1 : 0)));
    if (level > stationLevel(station, {})) levels[station.slug] = level;
    for (const { id, count } of station.levels.flatMap((l) => l.items)) {
      const part = progress.get(id);
      if (part === undefined) continue;
      const got = part.complete ? count : Math.min(count, Math.floor(part.count ?? 0));
      if (got > 0) parts[id] = got;
    }
  }
  return { stations, levels, parts };
}

/**
 * The player's hideout with an import added. It takes nothing away: of two levels the higher stays,
 * with everything it needs, and of two counts the larger. Items for levels already built are used
 * up, so they don't count.
 */
export function mergeHideout(mine: HideoutLog, theirs: ImportedHideout): HideoutLog {
  const { stations, parts } = theirs;
  let levels = mine.levels;
  for (const station of stations) {
    const level = theirs.levels[station.slug];
    if (level === undefined) continue;
    const higher = Math.max(level, stationLevel(station, levels));
    levels = raiseStation(stations, levels, station.slug, higher).levels;
  }
  const put: Record<string, number> = {};
  for (const station of stations) {
    for (const need of station.levels
      .slice(stationLevel(station, levels))
      .flatMap((l) => l.items)) {
      const got = parts[need.id];
      const key = itemKey(need.item, need.foundInRaid);
      if (got !== undefined) put[key] = (put[key] ?? 0) + got;
    }
  }
  const items = { ...mine.items };
  for (const [key, count] of Object.entries(put)) {
    items[key] = Math.min(ITEM_COUNT_CAP, Math.max(count, items[key] ?? 0));
  }
  return { version: 1, levels, items };
}
