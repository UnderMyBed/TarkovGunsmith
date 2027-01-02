import { createStoredEntry } from "../hooks/stored-entry.js";
import { isNewerHideoutLog, parseHideoutLog } from "./log.js";

/** The stored hideout. Only `setHideoutLog` writes it, and `clearPlayerProfile` removes it. */
export const hideoutEntry = createStoredEntry("tg:hideout");

/**
 * Whether the player has gone on from setting their levels, which a hideout with nothing built
 * can't say. It is no progress of theirs, so it is kept apart, but it is removed with the rest.
 */
export const hideoutSeenEntry = createStoredEntry("tg:hideout-seen");
export const isHideoutSeen = (): boolean => hideoutSeenEntry.read() !== null;
export const setHideoutSeen = (): void => void hideoutSeenEntry.write("yes");

/** Why the stored hideout can't be read, if it can't: it is broken, or a later version's. */
export function unreadableHideoutLog(): "broken" | "newer" | null {
  const raw = hideoutEntry.stored();
  if (raw === null || parseHideoutLog(raw) !== null) return null;
  return isNewerHideoutLog(raw) ? "newer" : "broken";
}
