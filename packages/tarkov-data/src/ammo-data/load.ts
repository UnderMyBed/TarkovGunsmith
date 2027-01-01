import { parseHeader } from "../snapshot/load.js";
import { AMMO_DATA_SCHEMA, type AmmoData } from "./types.js";

/**
 * Check a fetched `ammo.json` and type it. Like the Builder snapshot, only its header and lists
 * are checked: the generator validated the rest, in the same deploy as this code.
 */
export function parseAmmoData(json: unknown): AmmoData {
  const record = parseHeader(json, "ammo.json", AMMO_DATA_SCHEMA);
  for (const key of ["rounds", "vests", "plates", "guns"]) {
    if (!Array.isArray(record[key])) throw new Error(`ammo.json has no ${key} list`);
  }
  return record as unknown as AmmoData;
}
