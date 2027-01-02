import { createStoredEntry } from "../hooks/stored-entry.js";
import { isNewerHideoutLog, parseHideoutLog } from "./log.js";

/** The stored hideout. Only `setHideoutLog` writes it, and `clearPlayerProfile` removes it. */
export const hideoutEntry = createStoredEntry("tg:hideout");

/** Why the stored hideout can't be read, if it can't: it is broken, or a later version's. */
export function unreadableHideoutLog(): "broken" | "newer" | null {
  const raw = hideoutEntry.stored();
  if (raw === null || parseHideoutLog(raw) !== null) return null;
  return isNewerHideoutLog(raw) ? "newer" : "broken";
}
