import {
  buildPriceUnder,
  type AttachablePart,
  type BuildPrice,
  type PriceGate,
  type PricedPreset,
  type WeaponListItem,
} from "@tarkov/data";

export interface BenchPrice {
  /** What the parts the player can buy cost, the gun included. */
  readonly price: BuildPrice;
  /** Item ids the price leaves out, because the player cannot buy them. */
  readonly leftOut: readonly string[];
}

/**
 * What a build costs the player: everything they can buy, bought the cheapest way, and which
 * parts that leaves out. A part they cannot buy alone still counts when it comes with the gun.
 */
export function priceBench(
  gate: PriceGate,
  weapon: WeaponListItem,
  parts: readonly AttachablePart[],
  presets: readonly PricedPreset[],
): BenchPrice {
  const price = buildPriceUnder(gate, { weapon, parts, presets });
  if (price.status !== "unobtainable" || price.missing.includes(weapon.id)) {
    return { price, leftOut: [] };
  }
  const leftOut = [...new Set(price.missing)];
  const buyable = parts.filter((p) => !leftOut.includes(p.id));
  return { price: buildPriceUnder(gate, { weapon, parts: buyable, presets }), leftOut };
}
