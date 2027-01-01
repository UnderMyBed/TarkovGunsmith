import { compareText, type Quest } from "@tarkov/data";
import { mapName, shortMapName } from "./book.js";
import { stepsLeft } from "./steps.js";
import type { QuestView } from "./view.js";

/** The player's choice to see every map. */
export const ALL_MAPS = "all";

/** Where the player can work on a quest, seen from one map. */
export type QuestPlace = "ready" | "here" | "anyMap" | "noRaid" | "unlisted" | "otherMaps";

/** Keeps a quest and its map in place while its steps are ticked, until the player moves on. */
export interface QuestHold {
  readonly slug: string;
  readonly map: string;
  readonly place: QuestPlace;
}

export interface QuestMap {
  readonly slug: string;
  readonly name: string;
  readonly shortName: string;
  /** How many of the player's quests have a step left there. */
  readonly count: number;
}

/** The maps the player's quests are on, with most to do first. */
export function questMaps(view: QuestView, hold: QuestHold | null = null): readonly QuestMap[] {
  const { book, progress, yours } = view;
  const counts = new Map<string, number>(hold === null ? [] : [[hold.map, 0]]);
  for (const quest of yours) {
    for (const slug of new Set(stepsLeft(progress, quest).flatMap((step) => step.maps))) {
      counts.set(slug, (counts.get(slug) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([slug, count]) => ({
      slug,
      name: mapName(book, slug),
      shortName: shortMapName(book, slug),
      count,
    }))
    .sort((a, b) => b.count - a.count || compareText(a.name, b.name));
}

/**
 * The map to show, or `null` for all of them. `choice` is what the player picked: a map,
 * {@link ALL_MAPS}, or `null` before they have.
 */
export function chosenMap(maps: readonly QuestMap[], choice: string | null): string | null {
  if (choice === ALL_MAPS) return null;
  return maps.some((map) => map.slug === choice) ? choice : (maps[0]?.slug ?? null);
}

export function placeOf(
  view: QuestView,
  quest: Quest,
  map: string,
  hold: QuestHold | null = null,
): QuestPlace {
  if (hold?.slug === quest.slug && hold.map === map) return hold.place;
  const left = stepsLeft(view.progress, quest);
  if (left.length === 0) return "ready";
  if (left.some((step) => step.maps.includes(map))) return "here";
  if (left.some((step) => step.maps.length > 0)) return "otherMaps";
  if (left.some((step) => step.where === "anyRaid")) return "anyMap";
  return left.some((step) => step.where === "unlisted") ? "unlisted" : "noRaid";
}

/** The hold to set when a step of `quest` is ticked. Call it with the view from before the tick. */
export function holdQuest(
  view: QuestView,
  quest: Quest,
  map: string | null,
  hold: QuestHold | null,
): QuestHold | null {
  if (map === null) return null;
  if (hold?.slug === quest.slug && hold.map === map) return hold;
  return { slug: quest.slug, map, place: placeOf(view, quest, map) };
}
