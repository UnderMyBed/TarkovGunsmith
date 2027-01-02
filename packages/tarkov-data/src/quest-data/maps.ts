import { z } from "zod";
import { read } from "../ammo-data/read.js";
import { compareStrings, untranslated, type Fail } from "../snapshot/records.js";
import type { QuestDocuments, RawStep, StepType } from "./read.js";
import type { QuestData, QuestStep } from "./types.js";

const mapSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  normalizedName: z.string().min(1),
});

/** A text that says when: "on daytime Factory", "on night-time Factory". */
const DAY_TEXT = /\bdaytime\b/i;
const NIGHT_TEXT = /\bnight-?time\b/i;

const NIGHT_FACTORY = "night-factory";
const FACTORY = "factory";

/** Versions of a map a player would call by one name. */
const SAME_MAP = {
  [NIGHT_FACTORY]: FACTORY,
  "ground-zero-21": "ground-zero",
  "ground-zero-tutorial": "ground-zero",
  "the-lab-dark": "the-lab",
} as const;

/** The slug of the map a player would call it. */
export const mergedSlug = (slug: string): string =>
  (SAME_MAP as Readonly<Record<string, string>>)[slug] ?? slug;

/** Arena is a game of its own, so the maps document does not have it. */
const ARENA = { slug: "arena", name: "Arena" };
const ARENA_TEXT = /Arena|TeamFight|BlastGang|CheckPoint|LastHero/;

/** Steps done outside a raid: a map in their text says where something came from. */
const NOT_ON_A_MAP: ReadonlySet<StepType> = new Set([
  "buildWeapon",
  "dialogue",
  "experience",
  "giveItem",
  "giveQuestItem",
  "globalVariable",
  "sellItem",
  "skill",
  "taskStatus",
  "traderLevel",
  "traderStanding",
]);

/** The slugs of the maps a text says something is on, in any order: "on Woods, Customs, or Shoreline". */
export function mapsInText(text: string, maps: QuestData["maps"]): string[] {
  if (/excluding/i.test(text)) return [];
  const named = maps
    .map(({ name }) => name)
    .sort((a, b) => b.length - a.length)
    .join("|");
  const places = text.matchAll(
    new RegExp(`\\b(?:on|in|at|from) ((?:(?:, or |, | or | and )?(?:${named})\\b)+)`, "g"),
  );
  const found = [...places].map((match) => match[1]).join();
  return maps.filter(({ name }) => new RegExp(`\\b${name}\\b`).test(found)).map((m) => m.slug);
}

/**
 * The time of day a step on Factory counts at. The text decides. Without a word there, only a kill
 * takes it from the lists: for other steps upstream leaves one Factory out without meaning it.
 */
function timeOf(step: RawStep, listed: ReadonlySet<string>): QuestStep["time"] {
  if (DAY_TEXT.test(step.description)) return "day";
  if (NIGHT_TEXT.test(step.description)) return "night";
  if (step.type !== "shoot" || listed.has(FACTORY) === listed.has(NIGHT_FACTORY)) return null;
  return listed.has(FACTORY) ? "day" : "night";
}

/** The maps, and where each step is done. */
export function mapReader(
  docs: QuestDocuments,
  fail: Fail,
): {
  maps: QuestData["maps"];
  placeOf: (step: RawStep, at: string) => Pick<QuestStep, "maps" | "time">;
} {
  const slugById = new Map<string, string>();
  const nameBySlug = new Map<string, string>();
  for (const [id, raw] of Object.entries(docs.maps.maps)) {
    const map = read(mapSchema, raw, `maps/${id}`, fail);
    if (map === null) continue;
    if (map.name === `${id} Name`) fail(untranslated(`maps/${id}`, "name"));
    slugById.set(id, map.normalizedName);
    nameBySlug.set(map.normalizedName, map.name);
  }
  for (const slug of new Set([...Object.keys(SAME_MAP), ...Object.values(SAME_MAP)])) {
    if (!nameBySlug.has(slug)) fail(`maps: no map is called ${slug}`);
  }
  const maps = [...nameBySlug]
    .filter(([slug]) => mergedSlug(slug) === slug)
    .map(([slug, name]) => ({ slug, name }))
    .concat(nameBySlug.has(ARENA.slug) ? [] : [ARENA])
    .sort((a, b) => compareStrings(a.slug, b.slug));

  const placeOf = (step: RawStep, at: string): Pick<QuestStep, "maps" | "time"> => {
    const listed = new Set<string>();
    const places = [...step.zones, ...step.possibleLocations].map((place) => place.map);
    for (const id of [...step.maps, ...places]) {
      const slug = slugById.get(id);
      if (slug === undefined) fail(`${at}: map ${id} is not in the maps document`);
      else listed.add(slug);
    }
    const slugs = new Set([...listed].map(mergedSlug));
    if (slugs.size === 0 && !NOT_ON_A_MAP.has(step.type)) {
      const text = step.description;
      if (step.type !== "findItem" && ARENA_TEXT.test(text)) slugs.add(ARENA.slug);
      else for (const slug of mapsInText(text, maps)) slugs.add(slug);
    }
    return { maps: [...slugs].sort(), time: slugs.has(FACTORY) ? timeOf(step, listed) : null };
  };
  return { maps, placeOf };
}
