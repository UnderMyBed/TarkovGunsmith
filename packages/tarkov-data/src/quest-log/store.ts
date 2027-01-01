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

/**
 * Stores the log, or holds it for the page: when a later version's is stored, or when
 * `profileStored` says the profile its finished quests moved to is itself only held.
 */
export function writeQuestLog(log: QuestLog, profileStored: boolean): void {
  const raw = JSON.stringify(log);
  if (!profileStored || isNewerQuestLog(questLogEntry.stored())) questLogEntry.hold(raw);
  else questLogEntry.write(raw);
}
