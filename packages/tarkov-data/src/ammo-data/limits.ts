/**
 * The limits a release's `ammo.json` must meet, read by the release build and by
 * `pnpm verify:upstream`.
 */

/**
 * Minimum counts for ammo data built from upstream: a renamed type or field makes rows vanish
 * rather than fail to parse. Each is about half of live on 2027-01-01, given beside it.
 */
export const AMMO_FLOORS = {
  rounds: 97, // 194
  cashSources: 80, // 161
  barterSources: 13, // 27
  craftSources: 14, // 29
  /** Sources a quest opens, 28. A renamed `taskUnlock` would leave every one of them open. */
  questSources: 14,
  /** Craft ingredients handed back, 28. Without the mark their price would count as spent. */
  craftTools: 14,
  softVests: 30, // 61
  plateVests: 29, // 58
  plates: 14, // 28
  guns: 83, // 166
} as const;

/**
 * Size budget for `ammo.json`, which every visit to the Ammo page downloads, measured as
 * `SNAPSHOT_BUDGET` is. Live on 2027-01-01: 21 KB gzip and 145 KB raw.
 */
export const AMMO_BUDGET = {
  gzipBytes: 30 * 1024,
  rawBytes: 256 * 1024,
} as const;
