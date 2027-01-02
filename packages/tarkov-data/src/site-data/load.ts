import { parseHeader } from "../snapshot/load.js";
import { SITE_DATA_SCHEMA, type SiteData } from "./types.js";

/** Check a fetched `site.json`: its header and containers, as the other files are. */
export function parseSiteData(json: unknown): SiteData {
  const record = parseHeader(json, "site.json", SITE_DATA_SCHEMA);
  const { counts, maps } = record;
  if (counts === null || typeof counts !== "object" || Array.isArray(counts)) {
    throw new Error("site.json has no counts map");
  }
  if (!Array.isArray(maps)) throw new Error("site.json has no maps list");
  return record as unknown as SiteData;
}
