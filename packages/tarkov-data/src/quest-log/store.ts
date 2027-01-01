import { createStoredEntry } from "../hooks/stored-entry.js";
import { EMPTY_QUEST_LOG, isNewerQuestLog, parseQuestLog, type QuestLog } from "./log.js";

/**
 * The stored quest log. Only `setQuestProgress` and the profile's setters write it: what is
 * finished is split between the two entries, and those keep it in one of them.
 */
export const questLogEntry = createStoredEntry("tg:quest-log");

let cached: { readonly raw: string | null; readonly log: QuestLog } | null = null;

/** The log as the page has it, empty when there is none to read. The same object until it changes. */
export function readQuestLog(): QuestLog {
  const raw = questLogEntry.read();
  if (cached?.raw !== raw) cached = { raw, log: parseQuestLog(raw) ?? EMPTY_QUEST_LOG };
  return cached.log;
}

/** Why the stored log can't be read, if it can't: it is broken, or a later version's. */
export function unreadableQuestLog(): "broken" | "newer" | null {
  const raw = questLogEntry.stored();
  if (raw === null || parseQuestLog(raw) !== null) return null;
  return isNewerQuestLog(raw) ? "newer" : "broken";
}

/** Whether the log is held because the profile its finished quests moved to is. */
let heldForProfile = false;

/** Stores the log, or holds it for the page when the browser refuses or a later version's is there. */
export function writeQuestLog(log: QuestLog): boolean {
  const raw = JSON.stringify(log);
  heldForProfile = false;
  if (unreadableQuestLog() !== "newer") return questLogEntry.write(raw);
  questLogEntry.hold(raw);
  return false;
}

/** Holds the log with a profile the browser hasn't stored: neither is true without the other. */
export function holdQuestLogWithProfile(log: QuestLog): void {
  questLogEntry.hold(JSON.stringify(log));
  heldForProfile = true;
}

/** The held profile is gone, and a log held with it goes too. */
export function dropQuestLogWithProfile(): void {
  if (heldForProfile) questLogEntry.drop();
  heldForProfile = false;
}
