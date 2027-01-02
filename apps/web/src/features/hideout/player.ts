import { possibleLevels, stationLevel, type HideoutLog, type PriceGate } from "@tarkov/data";
import type { HideoutBook, ItemCount } from "./book.js";

/** What a player's hideout is worked out from. `gate` is their profile, or `null` with none. */
export interface HideoutInput {
  readonly book: HideoutBook;
  readonly log: HideoutLog;
  readonly gate: PriceGate;
}

/** The same, with the level of every station there is, as high as others need it. */
export interface HideoutPlayer extends HideoutInput {
  readonly levels: ReadonlyMap<string, number>;
}

export function hideoutPlayer({ book, log, gate }: HideoutInput): HideoutPlayer {
  const { stations } = book.data;
  const levels = possibleLevels(stations, log.levels);
  return {
    book,
    log,
    gate,
    levels: new Map(stations.map((station) => [station.slug, stationLevel(station, levels)])),
  };
}

export const levelOf = ({ levels }: HideoutPlayer, slug: string): number => levels.get(slug) ?? 0;

/** How many the player has put aside, however many are asked for. */
export const held = ({ log }: HideoutInput, key: string): number => log.items[key] ?? 0;

/** How many of the ones asked for the player has. */
export const have = (input: HideoutInput, { key, count }: ItemCount): number =>
  Math.min(count, held(input, key));
