/**
 * The limits a release's `hideout.json` must meet, read by the release build and by
 * `pnpm verify:upstream`.
 */

/**
 * Minimum counts for hideout data built from upstream: a renamed type or field makes rows vanish
 * rather than fail to parse. Each is about half of live on 2027-01-01, given beside it.
 * Counts that one renamed field would empty are kept apart, so that a full one cannot hide it.
 */
export const HIDEOUT_FLOORS = {
  stations: 13, // 27
  levels: 34, // 69
  /** Items the levels use up, and those of them that must be found in raid. */
  needs: 146, // 292
  foundInRaid: 39, // 79
  /** Levels' needs of money. */
  cash: 14, // 28
  stationNeeds: 42, // 85
  traderNeeds: 2, // 5
  skillNeeds: 4, // 9
  /** Bonuses with words here. */
  gives: 38, // 77
  crafts: 105, // 211
  /** Parts handed back. Without the mark their price would count as spent. */
  craftTools: 85, // 171
  /** Without these the page would call a craft open that is not. */
  questCrafts: 16, // 33
  questItemCrafts: 5, // 10
  items: 194, // 389
  wikiLinks: 194, // 389
  /** Traders' offers of those items, and those a quest opens. */
  offers: 50, // 101
  questOffers: 9, // 18
  /** Items a trader buys. */
  sells: 179, // 359
  /** Items the game says are worth something. Without it, the flea market's fee isn't known. */
  worth: 189, // 379
  /** Items the flea market sells, those of them that ask for a level above its own, and the rest. */
  onFlea: 144, // 288
  lateOnFlea: 94, // 188
  neverOnFlea: 50, // 101
} as const;

/**
 * Size budget for `hideout.json`, which every visit to the Hideout page downloads, measured as
 * `SNAPSHOT_BUDGET` is. Live on 2027-01-01: 31 KB gzip and 155 KB raw.
 */
export const HIDEOUT_BUDGET = {
  gzipBytes: 40 * 1024,
  rawBytes: 256 * 1024,
} as const;
