import { parseHeader } from "../snapshot/load.js";
import { unpackMapData, type PackedMapData } from "./packed.js";
import { MAP_DATA_SCHEMA, type MapData } from "./types.js";

/**
 * Check a fetched `maps.json` and unpack it. Like the Builder snapshot, only its header and
 * containers are checked: the generator validated the rest, in the same deploy as this code.
 */
export function parseMapData(json: unknown): MapData {
  const record = parseHeader(json, "maps.json", MAP_DATA_SCHEMA);
  for (const key of ["gameModes", "maps", "keys"]) {
    if (!Array.isArray(record[key])) throw new Error(`maps.json has no ${key} list`);
  }
  const places = record["places"];
  if (places === null || typeof places !== "object" || Array.isArray(places)) {
    throw new Error("maps.json has no places map");
  }
  return unpackMapData(record as unknown as PackedMapData);
}
