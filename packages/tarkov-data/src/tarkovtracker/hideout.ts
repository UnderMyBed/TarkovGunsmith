import type { HideoutNeed, HideoutStation } from "../hideout-data/types.js";
import { possibleLevels, raiseStation, stationLevel } from "../hideout-log/levels.js";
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

/** What was collected for these upgrades, by item key. */
function collected(
  needs: readonly HideoutNeed[],
  parts: ImportedHideout["parts"],
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const { id, item, foundInRaid } of needs) {
    const key = itemKey(item, foundInRaid);
    counts.set(key, (counts.get(key) ?? 0) + (parts[id] ?? 0));
  }
  return counts;
}

/**
 * The player's hideout with an import added. Of two levels the higher stays, with everything it
 * needs. What was collected for a level the import builds is used up, so it comes off the player's
 * count; then the larger stays of that and what there is for the levels still to build.
 */
export function mergeHideout(mine: HideoutLog, theirs: ImportedHideout): HideoutLog {
  const { stations, parts } = theirs;
  const own = possibleLevels(stations, mine.levels);
  let levels = own;
  for (const station of stations) {
    const level = theirs.levels[station.slug];
    if (level === undefined) continue;
    const higher = Math.max(level, stationLevel(station, levels));
    levels = raiseStation(stations, levels, station.slug, higher).levels;
  }
  const between = (from: (station: HideoutStation) => number, to?: typeof from) =>
    stations.flatMap((s) => s.levels.slice(from(s), to?.(s)).flatMap((level) => level.items));
  const before = (station: HideoutStation) => stationLevel(station, own);
  const after = (station: HideoutStation) => stationLevel(station, levels);

  const items = { ...mine.items };
  for (const [key, used] of collected(between(before, after), parts)) {
    items[key] = Math.max(0, (items[key] ?? 0) - used);
  }
  for (const [key, count] of collected(between(after), parts)) {
    items[key] = Math.min(ITEM_COUNT_CAP, Math.max(count, items[key] ?? 0));
  }
  return {
    version: 1,
    levels,
    items: Object.fromEntries(Object.entries(items).filter(([, count]) => count > 0)),
  };
}
