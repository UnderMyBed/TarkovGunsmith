import type { SnapshotSource } from "../snapshot/types.js";

/**
 * Version of `site.json`. Bump it with any change to {@link SiteData}: a tab opened before a deploy
 * is then asked to reload instead of misreading the new file.
 */
export const SITE_DATA_SCHEMA = 1;

/** How much the site holds, and its maps, for a page that needs none of the files themselves. */
export interface SiteData {
  readonly schema: typeof SITE_DATA_SCHEMA;
  readonly source: SnapshotSource;
  readonly dataAsOf: string;
  readonly counts: {
    /** Guns a build can start from. */
    readonly guns: number;
    readonly rounds: number;
    readonly quests: number;
    readonly stations: number;
    readonly maps: number;
  };
  /** In name order. */
  readonly maps: readonly {
    readonly slug: string;
    readonly name: string;
    readonly shortName: string;
  }[];
}
