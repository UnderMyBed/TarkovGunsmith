/**
 * What `tg:hideout` holds. It names stations by slug and keeps the stations and items the game data
 * doesn't have: they may be back with the next release.
 */
export interface HideoutLog {
  readonly version: 1;
  /** A station not built has no entry. The stash starts at 1 without one. */
  readonly levels: Readonly<Record<string, number>>;
  /** How many of an item the player has put aside, by {@link itemKey}. None has no entry. */
  readonly items: Readonly<Record<string, number>>;
}

export const EMPTY_HIDEOUT_LOG: HideoutLog = { version: 1, levels: {}, items: {} };

/** Ones found in raid are counted apart: bought ones don't do for an upgrade that asks for them. */
export const itemKey = (item: string, foundInRaid: boolean): string =>
  foundInRaid ? `${item}:fir` : item;
