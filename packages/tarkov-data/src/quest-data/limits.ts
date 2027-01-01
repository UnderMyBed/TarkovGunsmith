/**
 * The limits a release's `quests.json` must meet, read by the release build and by
 * `pnpm verify:upstream`.
 */

/**
 * Minimum counts for quest data built from upstream: a renamed type or field makes rows vanish
 * rather than fail to parse. Each is about half of live on 2027-01-01, given beside it.
 * Counts that one renamed field would empty are kept apart, so that a full one cannot hide it.
 */
export const QUEST_FLOORS = {
  quests: 263, // 527
  usec: 11, // 23
  bear: 11, // 23
  kappa: 5, // 11
  prestige: 1, // 3
  /** Quests with a level, and those that ask for a trader's loyalty level or standing. */
  levels: 125, // 251
  loyalty: 50, // 100
  reputation: 4, // 9
  /** Earlier quests waited for, by the status asked of them. */
  afterComplete: 111, // 223
  afterActive: 10, // 21
  afterFailed: 2, // 5
  /** Quests that wait for a number of a list of quests. */
  pools: 83, // 166
  /** Without these the page would call a quest open that is not. */
  hiddenVariable: 1, // 2
  hiddenDialogue: 6, // 12
  failsWith: 12, // 25
  failsIf: 9, // 18
  steps: 678, // 1357
  /** A hand-over and its find. Unmerged, a quest asks for the same thing twice. */
  mergedSteps: 61, // 122
  optionalSteps: 31, // 62
  countedSteps: 194, // 388
  mapSteps: 415, // 830
  /** Steps at one time of day on Factory. */
  factorySteps: 3, // 7
  foundInRaid: 125, // 250
  itemSteps: 290, // 580
  keySteps: 39, // 78
  gearSteps: 39, // 79
  moneyRewards: 208, // 417
  standingRewards: 178, // 357
  itemRewards: 151, // 302
  otherRewards: 30, // 60
  offerUnlocks: 97, // 194
  craftUnlocks: 14, // 28
  /** Quests that hand something over when accepted. */
  given: 32, // 64
} as const;

/**
 * Size budget for `quests.json`, which every visit to the Quests page downloads, measured as
 * `SNAPSHOT_BUDGET` is. Live on 2027-01-01: 114 KB gzip and 492 KB raw.
 */
export const QUEST_BUDGET = {
  gzipBytes: 140 * 1024,
  rawBytes: 640 * 1024,
} as const;
