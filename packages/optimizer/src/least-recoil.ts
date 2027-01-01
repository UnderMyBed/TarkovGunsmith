import { adaptMod, buildPriceUnder, partsById, resolveBuild } from "@tarkov/data";
import { DEFAULT_TIMEOUT_MS, finished } from "./optimize.js";
import { buildProblem, STAT_SCALE, UNKNOWN_PRICE, type SolverPart } from "./problem.js";
import { SolveTimeout } from "./relaxed.js";
import { searcher } from "./search.js";
import type { LeastRecoilInput, LeastRecoilResult } from "./types.js";

/*
 * A part's stat is one whole number that ranks builds by recoil, then price, then part count:
 * (recoil in ten-thousandths × RECOIL_STEP + roubles) × COUNT_STEP + 1. That keeps the three
 * apart in a build of up to 99 parts, whose prices at PRICE_CAP each are still under RECOIL_STEP;
 * the largest live weapon takes 81 with clashes ignored. The stat is exact while it is below 2^53,
 * so while the recoil modifiers sum to between −4.5 and 4.5; no live weapon's sum goes below −1.2.
 */
const RECOIL_SCALE = 1e4;
const RECOIL_STEP = 2e9;
const COUNT_STEP = 100;

/** What a part counts for when its price is unknown: more than any real build costs. */
const PRICE_CAP = 2e7;

/** Binary rounding of an ergonomics figure, in the units of {@link STAT_SCALE}. */
const ROUNDING = 1e-3;

/**
 * Answers, for one gun and one set of constraints, which build has the least recoil at a given
 * ergonomics. Ask one function for every ergonomics wanted: the work they share is done once.
 *
 * It is the build with the least recoil among those that reach `minErgonomics` and keep the pins,
 * locks, needs and left-out parts; then the one whose parts' prices sum to the least, an unknown
 * price after any known one; then the one with the fewest parts.
 *
 * The gun is taken as bought bare, whether or not it is for sale: a part only a preset supplies
 * is used only where it is pinned or locked, and what a preset brings does not lower the price a
 * build is ranked by. The budget is checked once, on the build found, by `buildPriceUnder`, with
 * locked parts of no known price left out.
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
    const recoil = Math.round(recoilModifier * RECOIL_SCALE);
    const roubles = Math.min(part.price, PRICE_CAP);
    parts.set(id, {
      ...part,
      stat: (recoil * RECOIL_STEP + roubles) * COUNT_STEP + 1,
      price: -Math.round(ergonomicsDelta * STAT_SCALE),
    });
  }
  const run = {
    ...problem,
    parts,
    paths: [{ presetId: null, price: 0, covers: new Map<string, number>() }],
    // Any budget at all makes the search keep the frontier.
    budget: Number.POSITIVE_INFINITY,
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
