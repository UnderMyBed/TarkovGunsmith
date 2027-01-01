import type { AmmoRow } from "./evaluate.js";
import { bySourceThenId, byKill, hitsOf } from "./sort.js";

/** Best first: fewest hits, surest kill, then the cheapest. Explosives are left out. */
function ranked(rows: readonly AmmoRow[]): AmmoRow[] {
  return rows
    .filter((row) => row.kill !== null)
    .sort((a, b) => byKill(a, b) || bySourceThenId(a, b));
}

/**
 * The best round to buy now, of rows that share a caliber. One sold for cash comes before any that
 * takes a trade.
 */
export function bestBuy(rows: readonly AmmoRow[]): AmmoRow | null {
  const buyable = ranked(rows).filter((row) => row.access.status === "buyable");
  return buyable.find((row) => row.access.source?.kind === "cash") ?? buyable[0] ?? null;
}

/** Every round that kills in fewer hits than {@link bestBuy}, however it is got, best first. */
export function betterRounds(rows: readonly AmmoRow[]): AmmoRow[] {
  const now = bestBuy(rows);
  const limit = now === null ? Number.POSITIVE_INFINITY : hitsOf(now);
  return ranked(rows).filter((row) => hitsOf(row) < limit);
}

/**
 * What to work toward from {@link bestBuy}: trades the player can make now, then locked rounds,
 * fewest loyalty levels away first, then crafts, each killing in fewer hits than the one before.
 * At most three: the nearest, and the two best.
 */
export function workToward(rows: readonly AmmoRow[]): AmmoRow[] {
  const better = betterRounds(rows);
  const of = (status: AmmoRow["access"]["status"]) =>
    better.filter((row) => row.access.status === status);
  const locked = of("locked").sort((a, b) => a.access.levelsShort - b.access.levelsShort);
  const steps: AmmoRow[] = [];
  for (const row of [...of("buyable"), ...locked, ...of("craft")]) {
    const last = steps.at(-1);
    if (last === undefined || hitsOf(row) < hitsOf(last)) steps.push(row);
  }
  return steps.length > 3 ? [steps[0]!, ...steps.slice(-2)] : steps;
}
