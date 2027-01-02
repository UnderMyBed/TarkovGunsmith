import { parseHeader } from "../snapshot/load.js";
import { unpackHideoutData, type PackedHideoutData } from "./packed.js";
import { HIDEOUT_DATA_SCHEMA, type HideoutData } from "./types.js";

/**
 * Check a fetched `hideout.json` and unpack it. Like the Builder snapshot, only its header and
 * containers are checked: the generator validated the rest, in the same deploy as this code.
 */
export function parseHideoutData(json: unknown): HideoutData {
  const record = parseHeader(json, "hideout.json", HIDEOUT_DATA_SCHEMA);
  for (const key of ["stations", "crafts", "items"]) {
    if (!Array.isArray(record[key])) throw new Error(`hideout.json has no ${key} list`);
  }
  for (const key of ["traders", "quests"]) {
    const value = record[key];
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      throw new Error(`hideout.json has no ${key} map`);
    }
  }
  return unpackHideoutData(record as unknown as PackedHideoutData);
}
