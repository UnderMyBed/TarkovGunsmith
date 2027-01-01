import type { AmmoRound } from "@tarkov/data";
import { caliberName } from "../builds/calibers.js";

/** A gun to find rounds by: one from the data, or a saved build under its own name. */
export interface SearchedGun {
  readonly name: string;
  readonly shortName?: string;
  readonly caliber: string;
}

/** Lower case, without spaces and hyphens. Dots stay: ".45" is not "5.45". */
const squash = (text: string) => text.toLowerCase().replace(/×/g, "x").replace(/[\s-]/g, "");

/** `text` holds `part`, which may leave out the dots of a caliber: "556" finds 5.56x45. */
const holds = (text: string, part: string) =>
  text.includes(part) || text.replaceAll(".", "").includes(part);

/** `name` holds `query` from the start of a word or number: "416" finds the HK 416A5. */
function gunMatches(name: string, query: string): boolean {
  return [...name.matchAll(/[a-z]+|\d+/gi)].some(({ index }) =>
    squash(name.slice(index)).startsWith(query),
  );
}

/**
 * Whether a search finds a round: by its name or caliber, every word in any order, or by the name
 * of a gun that fires it. An empty search finds every round.
 */
export function matchesSearch(
  round: AmmoRound,
  query: string,
  guns: readonly SearchedGun[],
): boolean {
  const phrase = squash(query);
  if (phrase === "") return true;
  const fields = [round.shortName, round.name, caliberName(round.caliber)].map(squash);
  const words = query.split(/\s+/).map(squash).filter(Boolean);
  return (
    fields.some((field) => holds(field, phrase)) ||
    words.every((word) => fields.some((field) => holds(field, word))) ||
    guns.some(
      (gun) =>
        gun.caliber === round.caliber &&
        [gun.name, gun.shortName ?? ""].some((name) => gunMatches(name, phrase)),
    )
  );
}
