import type { AmmoRound } from "@tarkov/data";
import { caliberName } from "../builds/calibers.js";

/** A gun to find rounds by: one from the data, or a saved build under its own name. */
export interface SearchedGun {
  readonly name: string;
  readonly shortName?: string;
  readonly caliber: string;
}

/** Lower case, without spaces and hyphens. Dots stay: ".45" is not "5.45". */
const squash = (text: string) =>
  text.normalize("NFC").toLowerCase().replace(/×/g, "x").replace(/[\s-]/g, "");

/** `text` holds `part`, which may leave out the dots of a caliber: "556" finds 5.56x45. */
const holds = (text: string, part: string) =>
  text.includes(part) || text.replaceAll(".", "").includes(part);

/**
 * `name` holds `query` from its start, or from the start of a word or number: "416" finds the
 * HK 416A5. A query that isn't plain ASCII may be anywhere, since not every script puts spaces
 * between words.
 */
function gunMatches(name: string, query: string): boolean {
  const whole = squash(name);
  if (whole.startsWith(query)) return true;
  if (/[^\0-\x7f]/.test(query) && whole.includes(query)) return true;
  return [...name.normalize("NFC").matchAll(/\p{L}+|\p{N}+/gu)].some(({ index }) =>
    squash(name.normalize("NFC").slice(index)).startsWith(query),
  );
}

const fieldsOf = (round: AmmoRound) =>
  [round.shortName, round.name, caliberName(round.caliber)].map(squash);

/**
 * The rounds a search finds: by name or caliber, or by the name of a gun that fires them. When
 * nothing holds the whole search, it is those that hold every word of it, in any order. An empty
 * search finds every round.
 */
export function searchRounds(
  rounds: readonly AmmoRound[],
  query: string,
  guns: readonly SearchedGun[],
): readonly AmmoRound[] {
  const phrase = squash(query);
  if (phrase === "") return rounds;
  const calibers = new Set(
    guns
      .filter(({ name, shortName = "" }) => [name, shortName].some((n) => gunMatches(n, phrase)))
      .map((gun) => gun.caliber),
  );
  const whole = rounds.filter(
    (round) => calibers.has(round.caliber) || fieldsOf(round).some((field) => holds(field, phrase)),
  );
  if (whole.length > 0) return whole;
  const words = query.split(/\s+/).map(squash).filter(Boolean);
  return rounds.filter((round) => {
    const fields = fieldsOf(round);
    return words.every((word) => fields.some((field) => holds(field, word)));
  });
}
