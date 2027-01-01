import type { AmmoData, AmmoRound } from "@tarkov/data";
import { formatRub } from "../builder/build-price.js";
import { caliberName } from "../builds/calibers.js";
import type { RoundAccess } from "./access.js";
import type { Armor } from "./armor.js";
import type { AmmoRow } from "./evaluate.js";
import { ALL_CALIBERS, type AmmoBoardState } from "./use-ammo-board.js";

const MATERIALS: Readonly<Record<string, string>> = {
  Aluminium: "aluminium",
  Aramid: "aramid",
  ArmoredSteel: "steel",
  Ceramic: "ceramic",
  Combined: "composite",
  Glass: "glass",
  Titan: "titanium",
  UHMWPE: "polyethylene",
};

/** "steel" for upstream's "ArmoredSteel". */
export function materialName(material: string): string {
  return MATERIALS[material] ?? material.toLowerCase();
}

/** A chance as the table writes it, without the sign: "0", "<1", "65". */
export function percentText(chance: number): string {
  if (chance <= 0) return "0";
  return chance < 0.01 ? "<1" : String(Math.round(chance * 100));
}

/** "54", or "9×35" for a shell of nine pellets. */
export function damageText({ projectiles, damage }: AmmoRound): string {
  return projectiles > 1 ? `${projectiles}×${damage}` : String(damage);
}

/** Hits to kill: "40+" past what is simulated, and a dash for an explosive. */
export function hitsText({ kill }: AmmoRow): string {
  return kill === null ? "–" : String(kill.hitsToKill ?? "40+");
}

/** "₽169 each", "about ₽1,494 each" for an estimate, or "" when it isn't known. */
export function costText({ source, priceRUB }: RoundAccess): string {
  if (source === null || priceRUB === null) return "";
  return `${source.kind === "cash" ? "" : "about "}${formatRub(priceRUB)} each`;
}

/** What the table lists: "11 rounds in 5.56x45", or "0 of 2 rounds matching “m995”". */
export function countText({
  list,
  hidden,
  query,
  caliber,
}: Pick<AmmoBoardState, "list" | "hidden" | "query" | "caliber">): string {
  const total = list.length + hidden;
  const of = hidden > 0 ? `${list.length} of ` : "";
  let what = ` in ${caliberName(caliber)}`;
  if (query !== "") what = ` matching “${query}”`;
  else if (caliber === ALL_CALIBERS) what = "";
  return `${of}${total} ${total === 1 ? "round" : "rounds"}${what}`;
}

/** What the target wears, in words. */
export function armorText(armor: Armor | null, data: Pick<AmmoData, "vests" | "plates">): string {
  const vest = data.vests.find((v) => v.id === armor?.vestId);
  if (vest === undefined) return "Nothing in the way. Hits depend on damage alone.";
  const plate = data.plates.find((p) => p.id === armor?.plateId);
  const parts = [`${vest.shortName}.`];
  if (plate !== undefined) {
    const { armorClass, material, durability } = plate.layer;
    // Names said as letters take the article of the first one: "an ESAPI", "an NST".
    const article = /^([AEIO]|NST)/.test(plate.shortName) ? "an" : "a";
    parts[0] = `${vest.shortName} with ${article} ${plate.shortName} plate.`;
    parts.push(
      `Plate: class ${armorClass} ${materialName(material)}, ${Math.round(durability)} durability.`,
    );
  }
  if (vest.soft !== null) {
    const { armorClass, durability } = vest.soft;
    parts.push(
      `${plate ? "Vest behind it" : "No plate"}: class ${armorClass}, ${Math.round(durability)} durability.`,
    );
  }
  return parts.join(" ");
}

/**
 * What there is past the best buy, when none of it is a step to work toward: a few rounds and how
 * they are got, or that there are none.
 */
export function betterText(
  best: AmmoRow | null,
  better: readonly AmmoRow[],
  caliber: string,
): string {
  if (better.length === 0) {
    return best === null
      ? `No ${caliber} round kills within 40 hits.`
      : `Nothing in ${caliber} kills in fewer.`;
  }
  const shown = better.slice(0, 3);
  const [names, kill, them] = [
    shown.map((row) => row.round.shortName).join(", "),
    shown.length === 1 ? "kills" : "kill",
    shown.length === 1 ? "it" : "them",
  ];
  if (shown.every((row) => row.access.status === "raid")) {
    return best === null
      ? `You can only find ${names} in raid.`
      : `${names} ${kill} in fewer, but you can only find ${them} in raid.`;
  }
  const ways = shown.map(({ round, access }) => `${round.shortName} (${lowerOnly(access.text)})`);
  return best === null
    ? `Other ways to get one: ${ways.join(", ")}.`
    : `${ways.join(", ")} ${kill} in fewer.`;
}

const lowerOnly = (text: string) => text.replace(/^Only/, "only");
