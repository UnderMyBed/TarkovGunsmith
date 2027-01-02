import { createStoredEntry } from "../hooks/stored-entry.js";
import { EMPTY_QUEST_LOG, isNewerQuestLog, parseQuestLog, type QuestLog } from "./log.js";

/**
 * The stored profile and quest log. Only `setQuestProgress` and the profile's setters write them:
 * what is finished is split between the two, and those keep it in one of them.
 */
export const profileEntry = createStoredEntry("tg:player-profile", dropPair);
export const questLogEntry = createStoredEntry("tg:quest-log", dropPair);

/** Whether the two are held as a pair: a quest moved between them, so neither is true alone. */
let heldAsPair = false;

/** Holds both for the page, until they are written or another tab changes either one. */
export function holdPair(profile: string, log: QuestLog): void {
  profileEntry.hold(profile);
  questLogEntry.hold(JSON.stringify(log));
  heldAsPair = true;
}

/** Another tab has changed one of them: a pair goes whole. */
function dropPair(): void {
  if (!heldAsPair) return;
  heldAsPair = false;
  for (const entry of [profileEntry, questLogEntry]) {
    entry.drop();
    entry.changed();
  }
}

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

/** Whether the page has a log of its own, which the browser refused or a later version's stays over. */
export const isQuestLogHeld = (): boolean => !questLogEntry.isStored();

/** Stores the log, or holds it for the page when the browser refuses or a later version's is there. */
export function writeQuestLog(log: QuestLog): boolean {
  const raw = JSON.stringify(log);
  heldAsPair = false;
  if (unreadableQuestLog() !== "newer") return questLogEntry.write(raw);
  questLogEntry.hold(raw);
  return false;
}
