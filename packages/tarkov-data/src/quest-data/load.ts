import { parseHeader } from "../snapshot/load.js";
import { unpackQuestData, type PackedQuestData } from "./packed.js";
import { QUEST_DATA_SCHEMA, type QuestData } from "./types.js";

/**
 * Check a fetched `quests.json` and unpack it. Like the Builder snapshot, only its header and
 * containers are checked: the generator validated the rest, in the same deploy as this code.
 */
export function parseQuestData(json: unknown): QuestData {
  const record = parseHeader(json, "quests.json", QUEST_DATA_SCHEMA);
  for (const key of ["items", "maps", "quests"]) {
    if (!Array.isArray(record[key])) throw new Error(`quests.json has no ${key} list`);
  }
  const { traders } = record;
  if (traders === null || typeof traders !== "object" || Array.isArray(traders)) {
    throw new Error("quests.json has no traders map");
  }
  return unpackQuestData(record as unknown as PackedQuestData);
}
