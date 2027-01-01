import { adaptMod, buildPriceUnder, partsById, resolveBuild } from "@tarkov/data";
import { DEFAULT_TIMEOUT_MS, finished } from "./optimize.js";
import {
  buildProblem,
  STAT_SCALE,
  UNKNOWN_PRICE,
  type Problem,
  type SolverPart,
  type SolverPath,
} from "./problem.js";
import { SolveTimeout } from "./relaxed.js";
import { searcher } from "./search.js";
import type { LeastRecoilInput, LeastRecoilResult } from "./types.js";

/*
 * A build's stat is one whole number that ranks it by recoil, then price, then part count: the sum
 * of (recoil in ten-thousandths × RECOIL_STEP + roubles) × COUNT_STEP + 1 over its parts, and the
 * gun's roubles. That keeps the three apart within PACKED_LIMITS: 99 parts add less than
 * COUNT_STEP, and their prices and the gun's, at PRICE_CAP each, less than RECOIL_STEP; and up to
 * a recoil of 4.5 the stat is below 2^53, so exact.
 */
const RECOIL_SCALE = 1e4;
const RECOIL_STEP = 2e9;
const COUNT_STEP = 100;

/** What a part or the gun counts for when its price is unknown: more than any real build costs. */
const PRICE_CAP = 1.9e7;

/**
 * The most parts a build may hold, the most its recoil modifiers may sum to either way, and what
 * its known prices, the gun's included, must sum to less than, for the stat to be right.
 * `pnpm verify:upstream` checks that no live weapon can pass them.
 */
export const PACKED_LIMITS = { parts: COUNT_STEP - 1, recoil: 4.5, price: PRICE_CAP };

/** Binary rounding of an ergonomics figure, in the units of {@link STAT_SCALE}. */
const ROUNDING = 1e-3;

const roubles = (price: number) => Math.min(price, PRICE_CAP);

/**
 * The ways to buy the gun without those that can't be the best for any build: another costs no
 * more even when every part it doesn't bring is bought besides. That holds for ties on price too.
 */
function waysWorthTrying({ paths, parts }: Problem): SolverPath[] {
  const covers = (way: SolverPath, other: SolverPath) => {
    let price = roubles(way.price);
    for (const [id, n] of other.covers) {
      const part = parts.get(id);
      const short = n - (way.covers.get(id) ?? 0);
      if (part === undefined || short <= 0) continue;
      if (!part.available) return false;
      price += short * roubles(part.price);
    }
    return price <= roubles(other.price);
  };
  const kept: SolverPath[] = [];
  for (const path of paths) {
    if (kept.some((way) => covers(way, path))) continue;
    kept.splice(0, kept.length, ...kept.filter((way) => !covers(path, way)), path);
  }
  return kept;
}

/**
 * Answers, for one gun and one set of constraints, which build has the least recoil at a given
 * ergonomics. Ask one function for every ergonomics wanted: the work they share is done once.
 *
 * It is the build with the least recoil among those that reach `minErgonomics` and keep the pins,
 * locks, needs and left-out parts, over every way the player can buy the gun, as `optimize` counts
 * them; then the one that costs the least, an unknown price after any known one; then the one with
 * the fewest parts, then the most ergonomics. With no way to buy the gun there is none.
 *
 * The budget is checked once, on the build found, by `buildPriceUnder`, with locked parts of no
 * known price left out.
 *
 * {@link searcher} keeps every trade between price and stat. Here the price is minus the
 * ergonomics, so each of its whole builds has the least stat at its ergonomics, and the cap
 * drops those with too little.
 */
export function leastRecoil(input: LeastRecoilInput): (minErgonomics: number) => LeastRecoilResult {
  const { weapon, weaponItem, presets, slotTree, constraints } = input;
  const catalog = partsById(input.parts);
  // Any objective: the stat is replaced below.
  const problem = buildProblem({ ...input, objective: "min-recoil" }, catalog);
  const parts = new Map<string, SolverPart>();
  for (const [id, part] of problem.parts) {
    const { ergonomicsDelta, recoilModifier } = adaptMod(catalog.get(id)!);
    parts.set(id, {
      ...part,
      stat: Math.round(recoilModifier * RECOIL_SCALE) * RECOIL_STEP * COUNT_STEP + 1,
      instead: -Math.round(ergonomicsDelta * STAT_SCALE),
    });
  }
  const run = {
    ...problem,
    parts,
    paths: waysWorthTrying(problem),
    // Any budget at all makes the search keep the frontier.
    budget: Number.POSITIVE_INFINITY,
    priceInStat: (price: number) => roubles(price) * COUNT_STEP,
    wholeStats: true,
  };
  const search = searcher(run, slotTree, catalog);
  return (minErgonomics) => {
    const deadline = Date.now() + (input.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    const cap = Math.floor((weapon.baseErgonomics - minErgonomics) * STAT_SCALE + ROUNDING);
    try {
      const found = search(deadline, cap);
      if (found === null) return { ok: false, reason: "none" };
      const { placed, attachments } = resolveBuild(slotTree, found.attachments, catalog);
      if (constraints.budgetRub !== undefined) {
        const paid = placed.filter(
          (p) =>
            !(problem.locks.has(p.path) && problem.parts.get(p.itemId)!.price >= UNKNOWN_PRICE),
        );
        const price = buildPriceUnder(constraints.profile, {
          weapon: { ...weaponItem, id: weapon.id },
          parts: paid.map((p) => p.part),
          presets,
        });
        if (price.status !== "priced" || price.totalRUB > constraints.budgetRub) {
          return { ok: false, reason: "over-budget" };
        }
      }
      return { ok: true, ...finished(weapon, attachments, placed) };
    } catch (error) {
      if (error instanceof SolveTimeout) return { ok: false, reason: "timeout" };
      throw error;
    }
  };
}
