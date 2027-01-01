import type { AmmoRound } from "@tarkov/data";
import { caliberName } from "../builds/calibers.js";

/** A gun to find rounds by: one from the data, or a saved build under its own name. */
export interface SearchedGun {
  readonly name: string;
  readonly shortName?: string;
  readonly caliber: string;
}

/** Lower case, without spaces and hyphens. Dots stay: ".45" is not "5.45". */
const squash = (text: string) => written(text).replace(/[\s-]/g, "");
const written = (text: string) => text.normalize("NFC").toLowerCase().replace(/×/g, "x");

/**
 * Finds `part`, squashed, in a text as written, which may have spaces, hyphens and dots that it
 * leaves out: "556" is in "5.56x45mm". A number is found only from its start: ".45" is in ".45 ACP"
 * and not in "5.45x39mm".
 */
function finder(part: string): RegExp {
  const start = /^\d/.test(part) ? "(?<!\\d\\.?)" : part.startsWith(".") ? "(?<!\\d)" : "";
  const letters = [...part].map((ch) => ch.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&"));
  const body = letters.reduce((left, ch, i) => {
    const isInNumber = /\d/.test(ch) && /\d/.test(part[i - 1] ?? "");
    return left + (isInNumber ? "\\.?" : "[\\s.-]*") + ch;
  });
  return new RegExp(start + body, "u");
}

/** Tells whether a round's name or caliber holds `part`. "9mm" is also every caliber of 9x. */
function roundHolds(part: string): (round: AmmoRound) => boolean {
  const pattern = finder(part);
  const bore = /^([\d.]+)mm$/.exec(part)?.[1];
  return ({ shortName, name, caliber }) => {
    const shown = caliberName(caliber);
    return (
      (bore !== undefined && shown.startsWith(`${bore}x`)) ||
      [shortName, name, shown].some((text) => pattern.test(written(text)))
    );
  };
}

/**
 * `name` holds `query` from its start, or from the start of a word or number: "416" finds the
 * HK 416A5. A query that isn't plain ASCII may be anywhere, since not every script puts spaces
 * between words.
 */
function gunMatches(name: string, query: string): boolean {
  const whole = squash(name);
  if (whole.startsWith(query)) return true;
  if (/[^\0-\x7f]/.test(query) && whole.includes(query)) return true;
  return [...name.normalize("NFC").matchAll(/\p{L}+|\p{N}+(?:\.\p{N}+)*/gu)].some(({ index }) =>
    squash(name.normalize("NFC").slice(index)).startsWith(query),
  );
}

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
  const inRound = roundHolds(phrase);
  const whole = rounds.filter((round) => calibers.has(round.caliber) || inRound(round));
  if (whole.length > 0) return whole;
  const words = query
    .replace(/(\d)\s+(?=mm\b)/gi, "$1")
    .split(/\s+/)
    .map(squash)
    .filter(Boolean)
    .map(roundHolds);
  return rounds.filter((round) => words.every((holds) => holds(round)));
}
