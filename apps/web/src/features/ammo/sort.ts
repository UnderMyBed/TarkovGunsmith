import { compareText } from "@tarkov/data";
import { byAccess, byPrice } from "./access.js";
import type { AmmoRow } from "./evaluate.js";

export type RoundSort = "kill" | "damage" | "penetration" | "buy";

/** Hits to kill, `Infinity` for a round that does not within those simulated. */
export function hitsOf({ kill }: AmmoRow): number {
  return kill?.hitsToKill ?? Number.POSITIVE_INFINITY;
}

/**
 * Chance the target is dead at the killing hit, or after every hit simulated without one. To four
 * places: past that it is rounding error, which must not outrank a lower price.
 */
function chanceAtKill({ kill }: AmmoRow): number {
  if (kill === null) return 0;
  return Math.round((kill.curve.at((kill.hitsToKill ?? 0) - 1) ?? 0) * 1e4);
}

/** Fewest hits first, then the surest kill. Explosives last. */
export function byKill(a: AmmoRow, b: AmmoRow): number {
  const [hitsA, hitsB] = [hitsOf(a), hitsOf(b)];
  return (
    Number(a.kill === null) - Number(b.kill === null) ||
    (hitsA === hitsB ? 0 : hitsA - hitsB) ||
    chanceAtKill(b) - chanceAtKill(a)
  );
}

/** Easiest to get first, and then by id, so that no two rounds ever tie. */
export function bySourceThenId(a: AmmoRow, b: AmmoRow): number {
  return byAccess(a.access, b.access) || compareText(a.round.id, b.round.id);
}

const shotDamage = ({ round }: AmmoRow) => round.damage * round.projectiles;
const byStats = (a: AmmoRow, b: AmmoRow) =>
  b.round.penetration - a.round.penetration || b.round.damage - a.round.damage;
const canBuy = ({ access }: AmmoRow) => Number(access.status === "buyable");

const ORDERS: Readonly<Record<RoundSort, (a: AmmoRow, b: AmmoRow) => number>> = {
  kill: byKill,
  damage: (a, b) => shotDamage(b) - shotDamage(a),
  penetration: () => 0, // `byStats` already starts with it
  buy: (a, b) => canBuy(b) - canBuy(a) || byPrice(a.access.priceRUB, b.access.priceRUB),
};

/** A new list in the order asked for. Ties go to penetration, then damage, then `bySourceThenId`. */
export function sortRounds(rows: readonly AmmoRow[], sort: RoundSort): AmmoRow[] {
  const order = ORDERS[sort];
  return [...rows].sort((a, b) => order(a, b) || byStats(a, b) || bySourceThenId(a, b));
}
