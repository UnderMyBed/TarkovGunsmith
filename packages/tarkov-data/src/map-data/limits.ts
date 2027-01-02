/**
 * The limits a release's `maps.json` must meet, read by the release build and by
 * `pnpm verify:upstream`.
 */

/**
 * Minimum counts for map data built from upstream: a renamed type or field makes rows vanish
 * rather than fail to parse. Each is about half of live on 2027-01-01, given beside it.
 * Each mode has its own, so that a full one cannot hide an empty one.
 */
export const MAP_FLOORS = {
  maps: 7, // 14
  /** Maps with a drawing: one that upstream renames loses its own. */
  drawn: 8, // 10
  transits: 15, // 31
  stashes: 167, // 334
  /** Maps that ask for an item to get in. */
  withAccess: 2, // 5
  nightBosses: 1, // 3
  pvpExits: 74, // 149
  pveExits: 74, // 149
  seasonExits: 69, // 138
  /** PvP's ways out that cost something, that have a switch, and that take a PMC and a Scav. */
  paidExits: 9, // 19
  switchedExits: 5, // 10
  coopExits: 4, // 8
  pvpBosses: 24, // 48
  pveBosses: 36, // 72
  seasonBosses: 28, // 57
  bossPlaces: 39, // 79
  /** Groups that a lever or switch calls. */
  calledBosses: 1, // 2
  pvpLocks: 164, // 328
  pveLocks: 164, // 328
  seasonLocks: 171, // 343
  /** Quest steps with a known place, those places, and the ones not on the ground. */
  placedSteps: 282, // 564
  places: 320, // 640
  upstairs: 85, // 171
} as const;

/**
 * Size budget for `maps.json`, which every visit to the Maps page downloads, measured as
 * `SNAPSHOT_BUDGET` is. Live on 2027-01-01: 28 KB gzip and 83 KB raw.
 */
export const MAP_BUDGET = {
  gzipBytes: 36 * 1024,
  rawBytes: 128 * 1024,
} as const;
