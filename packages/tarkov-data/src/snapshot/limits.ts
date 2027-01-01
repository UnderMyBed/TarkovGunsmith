/**
 * The limits a release snapshot must meet. One copy: the release build and `pnpm
 * verify:upstream` both read these, so the scheduled check warns on exactly what would fail
 * a deploy.
 */

/**
 * Minimum counts for a snapshot built from upstream. Strict parsing catches a record that
 * changed shape; it cannot catch records that vanished, which is what a renamed type
 * (`propertiesType`, the preset type) or a renamed link (`baseItem`) looks like: the rows
 * stop being recognised and the snapshot comes out valid but gutted.
 *
 * Each floor is roughly half of live on 2026-10-16 (164 weapons, 2335 parts, 303 offers that
 * sell a weapon or part through a preset, 304 barter offers, 399 weapon presets on 164
 * weapons, and 90 quest-gated offers): low enough that ordinary churn
 * upstream never trips them, high enough that losing a whole class of rows always does.
 * Parts sit closer to live because a slot-graph break loses nearly all of them at once.
 */
export const UPSTREAM_FLOORS = {
  weapons: 50,
  parts: 2000,
  presetOffers: 150,
  barterOffers: 150,
  presets: 200,
  presetWeapons: 80,
  /**
   * Trader offers and barters gated by a quest. A renamed `taskUnlock` would not fail to
   * parse: every offer would simply lose its gate and read as unlocked.
   */
  questOffers: 45,
  /** 27 on 2026-12-30. A renamed `buildWeapon` objective would leave none. */
  gunsmithQuests: 13,
  /** 92, 65, 29 and 133 on 2026-12-31. Parts that stopped naming their category would leave none. */
  suppressors: 45,
  foregrips: 30,
  lights: 14,
  ironSights: 66,
} as const;

/**
 * Weapon presets upstream publishes with parts that conflict with each other, so no placement
 * exists. Each is left out of the snapshot, where any other preset that does not fit fails the
 * build. Only a `no-fit` is excused, so a listed preset returns as soon as upstream's data
 * lets it fit, and still fails the build if it breaks in any other way.
 */
export const SELF_CONFLICTING_PRESETS: ReadonlySet<string> = new Set([
  // GIAT FAMAS G2 "DP": holds both the FAMAS folding bipod (6ae9b395b78a889b6a09e4fa) and the
  // Ops Solutions bottom mount (6aea19c4ecdbc7c6c109bce2) the bipod lists in `conflictingItems`.
  "70726573657400000000000b",
]);

/**
 * Size budget for `builder-snapshot.json`, which every Builder visit downloads.
 *
 * The download is measured as gzip at level 8, because that is what Cloudflare Pages serves:
 * on 2026-12-31 it matched the edge's gzip within 0.2% on this file and on four others from the
 * site. Browsers ask for brotli, which the edge sent 2% smaller than its gzip here and at
 * most 2% larger on the others. No Node brotli setting reproduces the edge's brotli: quality 4
 * gave 267 KB for a file the edge sent at 425 KB.
 *
 * - 300 KB gzip. Live data measured 277 KB on 2026-12-31: 23 KB of
 *   headroom for upstream growth before a deliberate decision is needed.
 * - 6 MB raw. What the browser parses on load: 2904 KB on 2026-12-31 (parsed and unpacked in
 *   about 17 ms on a desktop). The raw cap guards a payload that compresses well but costs
 *   parse time and memory.
 */
export const SNAPSHOT_BUDGET = {
  gzipLevel: 8,
  gzipBytes: 300 * 1024,
  rawBytes: 6 * 1024 * 1024,
} as const;
