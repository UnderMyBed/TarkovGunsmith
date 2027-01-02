import type { GameMap } from "@tarkov/data";
import { shortName } from "../quests/book.js";
import type { QuestMap } from "../quests/maps.js";

/** A raid anyone can join, so the map to show a player the page knows nothing about. */
const FIRST_MAP = "ground-zero";

export interface MapChoice {
  readonly slug: string;
  readonly name: string;
  readonly shortName: string;
  /** How many of the player's quests have a step left there. */
  readonly count: number;
}

/**
 * The maps to have as buttons: the ones with the player's quests, most first. With no quests, the
 * drawn ones that need nothing to get in.
 */
export function chipOrder(maps: readonly GameMap[], questMaps: readonly QuestMap[]): string[] {
  const known = new Set(maps.map((map) => map.slug));
  const withQuests = questMaps.filter(({ slug, count }) => count > 0 && known.has(slug));
  if (withQuests.length > 0) return withQuests.map(({ slug }) => slug);
  return maps
    .filter(({ drawing, modes }) => drawing !== null && modes.pvp.access.length === 0)
    .map(({ slug }) => slug)
    .sort((a, b) => Number(b === FIRST_MAP) - Number(a === FIRST_MAP));
}

/** The map to open on: the one kept from last time, or the one with most to do. */
export function firstMap(
  maps: readonly GameMap[],
  questMaps: readonly QuestMap[],
  kept: string | null,
): string {
  const has = (slug: string | null | undefined) => maps.some((map) => map.slug === slug);
  const most = questMaps.find(({ slug, count }) => count > 0 && has(slug));
  if (kept !== null && has(kept)) return kept;
  return most?.slug ?? (has(FIRST_MAP) ? FIRST_MAP : maps[0]!.slug);
}

/** Every map as a button or in the list of others. `order` is the order the visit began with. */
export function mapChoices(
  maps: readonly GameMap[],
  questMaps: readonly QuestMap[],
  order: readonly string[],
): { readonly chips: readonly MapChoice[]; readonly others: readonly MapChoice[] } {
  const counts = new Map(questMaps.map((map) => [map.slug, map.count]));
  const choice = ({ slug, name }: GameMap): MapChoice => ({
    slug,
    name,
    shortName: shortName(slug, name),
    count: counts.get(slug) ?? 0,
  });
  return {
    chips: order.flatMap((slug) => maps.filter((map) => map.slug === slug).map(choice)),
    others: maps.filter((map) => !order.includes(map.slug)).map(choice),
  };
}

/** "35 minutes, 10–12 players". */
export function mapFacts({ minutes, players }: GameMap): string {
  const [least, most] = players.split("-");
  const count = most === undefined || most === least ? least : `${least}–${most}`;
  return [`${minutes} minutes`, ...(count ? [`${count} players`] : [])].join(", ");
}

/** What a player has to have to get in, as a sentence, or "". */
export function accessText(access: readonly string[]): string {
  const [item] = access;
  if (item === undefined) return "";
  if (access.length > 2) return "You need an access pass to get in.";
  const named = access.map((name) => `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name}`);
  return `You need ${named.join(" or ")} to get in.`;
}

/** From this level a player gets the harder Ground Zero, which is the one the data has. */
const HARDER_FROM = 21;

/** Which version of a map this is, where the game has two. `null` for a level that isn't set. */
export function versionText(slug: string, level: number | null): string {
  if (slug !== "ground-zero") return "";
  const shown = `level ${HARDER_FROM} and up`;
  const easier = "you play an easier";
  if (level === null) {
    return `This is the version for ${shown}. Below that ${easier} one with the same ways out.`;
  }
  return level < HARDER_FROM
    ? `Below level ${HARDER_FROM} ${easier} version, with the same ways out. This shows the one for ${shown}.`
    : `This is the version for ${shown}.`;
}
