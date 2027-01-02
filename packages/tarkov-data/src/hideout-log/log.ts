import { counts, isNewerVersion, isRecord, parseJson } from "../hooks/stored-json.js";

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

/** The most of one item the player can put aside. */
export const ITEM_COUNT_CAP = 999;

/**
 * The log in a parsed JSON value, or `null` when it isn't one. One bad part never costs the player
 * the rest.
 */
export function toHideoutLog(value: unknown): HideoutLog | null {
  if (!isRecord(value) || value["version"] !== 1) return null;
  return {
    version: 1,
    levels: Object.fromEntries(counts(value["levels"])),
    items: Object.fromEntries(
      counts(value["items"]).map(([key, count]) => [key, Math.min(ITEM_COUNT_CAP, count)]),
    ),
  };
}

/** The log in a stored string, or `null` when there is none this version can read. */
export const parseHideoutLog = (raw: string | null): HideoutLog | null =>
  toHideoutLog(parseJson(raw));

/** Whether a later version of the site wrote `raw`. */
export const isNewerHideoutLog = isNewerVersion;
