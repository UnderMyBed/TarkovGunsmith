import { describe, expect, it } from "vitest";
import {
  pagePrice,
  compareJudged,
  judge,
  randomRecords,
  unpricedPinPaths,
  weaponPrice,
  weaponUnobtainable,
  withLocks,
  withWishes,
  type Judged,
  type RecordsCase,
  type Relax,
} from "./__fixtures__/random-records.js";
import { prng } from "./__fixtures__/random-problem.js";
import { optimize } from "./optimize.js";
import type { OptimizationReason } from "./types.js";

const CASES = 400;
const MAX_BUILDS = 20_000;

/** Every build that passes the Builder's rules once `relax` lifts some of them. */
function buildsUnder(c: RecordsCase, relax: Relax): Judged[] {
  return c.builds.flatMap((b) => judge(c, b, relax) ?? []);
}

const locksOf = (c: RecordsCase): ReadonlyMap<string, string> =>
  c.input.constraints.lockedSlots ?? new Map<string, string>();

/** No budget, no pins, and no locks but `kept`. */
function unlocked(c: RecordsCase, kept: ReadonlySet<string> = new Set()): Relax {
  return {
    budget: true,
    dropPins: new Set(c.input.constraints.pinnedSlots.keys()),
    dropLocks: new Set([...locksOf(c).keys()].filter((path) => !kept.has(path))),
  };
}

/** No budget, and nothing asked for but the left-out parts: no pins, locks or needs. */
function bare(c: RecordsCase): Relax {
  return { ...unlocked(c), dropNeeds: new Set((c.input.constraints.needs ?? []).keys()) };
}

/** A failure the oracle can name exactly: the reason, and for a budget failure its cause. */
type Verdict = OptimizationReason | `infeasible-budget/${"over-budget" | "pins" | "unpriced"}`;

/**
 * Which of the needs, the locks and the left-out parts stop every build, with the pins dropped:
 * the needs, when `exists` says one does without them; else the locks; else the needs, when one
 * exists without either; else the left-out parts, when one exists with them allowed back.
 */
function trueBlame(c: RecordsCase, exists: (relax: Relax) => boolean): Verdict | null {
  const { needs = [], excluded = new Set() } = c.input.constraints;
  const { dropPins, dropLocks, dropNeeds } = bare(c);
  if (needs.length > 0 && exists({ budget: true, dropPins, dropNeeds })) return "needs-conflict";
  if (locksOf(c).size > 0 && exists({ budget: true, dropPins, dropLocks })) return "lock-conflict";
  if (needs.length > 0 && exists(bare(c))) return "needs-conflict";
  const back = { budget: true, allowExcluded: true };
  if (excluded.size > 0 && (exists(back) || exists({ ...bare(c), ...back }))) {
    return "excluded-conflict";
  }
  return null;
}

/**
 * The one verdict that is true of a case with no build:
 *
 * - the weapon, when no way to buy it is open;
 * - the budget, when a build exists without it:
 *   - over budget, when the gun alone is, or some build has a known price;
 *   - unpriced, when the gun has no known price;
 *   - else the unpriced pins, when dropping the pinned parts nobody prices gives a build of
 *     known price;
 *   - else the pins, when dropping every pin does;
 *   - else what {@link trueBlame} names, when lifting it gives a build of known price;
 *   - else unpriced: no build has a known price, pinned or not;
 * - else the pins, when a build exists once some are broken: a pinned part placed at its own
 *   pin's path as the pin would place it, and nowhere else unless the profile can get it;
 * - else what {@link trueBlame} names, when lifting it gives a build;
 * - else a required slot, when none exists with nothing asked for and conflicts ignored;
 * - else conflicts.
 *
 * Until the last two, "a build" is one that meets the needs and has no part left out.
 */
function trueVerdict(c: RecordsCase): Verdict {
  if (weaponUnobtainable(c)) return "weapon-unavailable";
  const { budgetRub, pinnedSlots } = c.input.constraints;
  if (budgetRub !== undefined) {
    const free = buildsUnder(c, { budget: true });
    if (free.length > 0) {
      const gun = weaponPrice(c);
      if (gun === null) return "infeasible-budget/unpriced";
      if (gun > budgetRub || free.some((j) => j.unknown === 0)) {
        return "infeasible-budget/over-budget";
      }
      const known = (relax: Relax) => buildsUnder(c, relax).some((j) => j.unknown === 0);
      if (known({ budget: true, dropPins: unpricedPinPaths(c) })) return "pinned-unpriced";
      if (known({ budget: true, pins: true })) return "infeasible-budget/pins";
      return trueBlame(c, known) ?? "infeasible-budget/unpriced";
    }
  }
  if (pinnedSlots.size > 0 && buildsUnder(c, { budget: true, pins: true }).length > 0) {
    return "pin-conflict";
  }
  const blamed = trueBlame(c, (relax) => buildsUnder(c, relax).length > 0);
  if (blamed !== null) return blamed;
  if (buildsUnder(c, { ...bare(c), allowExcluded: true, conflicts: true }).length === 0) {
    return "required-slot";
  }
  return "no-valid-combinations";
}

function verdictOf(result: Extract<ReturnType<typeof optimize>, { ok: false }>): Verdict {
  return result.reason === "infeasible-budget"
    ? `infeasible-budget/${result.cause}`
    : result.reason;
}

/**
 * Whether lifting what the failure names is enough: for a `pin-conflict`, dropping the pins it
 * names gives a build; for a `pinned-unpriced`, dropping the pinned parts it names (all of them
 * unpriced pins) gives a build of known price; for a `pins` budget failure, dropping the pins
 * it names does.
 */
function namedPinsSuffice(
  c: RecordsCase,
  result: Extract<ReturnType<typeof optimize>, { ok: false }>,
): boolean {
  const pins = c.input.constraints.pinnedSlots;
  let drop: Set<string>;
  if (result.reason === "pin-conflict") {
    return buildsUnder(c, { budget: true, dropPins: new Set(result.paths) }).length > 0;
  }
  if (result.reason === "pinned-unpriced") {
    const unpriced = unpricedPinPaths(c);
    const named = new Set(result.itemIds);
    drop = new Set([...unpriced].filter((path) => named.has(pins.get(path)!)));
    if (result.itemIds.some((id) => ![...drop].some((path) => pins.get(path) === id))) {
      return false;
    }
  } else if (result.reason === "infeasible-budget" && result.cause === "pins") {
    drop = new Set(result.paths);
  } else {
    return true;
  }
  return buildsUnder(c, { budget: true, dropPins: drop }).some((j) => j.unknown === 0);
}

describe("optimize — exact against brute force, from upstream-shaped records", () => {
  // The whole path a Builder run takes: records → buildProblem → refusals → solve → diagnose.
  // Every build of every case is judged by resolveBuild, buildPriceUnder and weaponSpec; the
  // optimizer must return a build exactly as good as the best, or say why none exists with a
  // reason that is true. The timeout is headroom for coverage instrumentation on a shared CI
  // runner, not a performance claim.
  it(`matches every build enumerated on ${CASES} random weapons`, () => {
    const rnd = prng(260);
    const tally = {
      compared: 0,
      feasible: 0,
      infeasible: 0,
      theorycraft: 0,
      budget: 0,
      pins: 0,
      presets: 0,
      accuracy: 0,
    };
    const reasons = new Map<string, number>();
    for (let t = 0; t < CASES; t++) {
      const c = randomRecords(rnd, MAX_BUILDS);
      if (c === null) continue;
      let best: Judged | null = null;
      for (const judged of buildsUnder(c, {})) {
        if (best === null || compareJudged(judged, best) < 0) best = judged;
      }
      const result = optimize(c.input);
      const label = `case ${t}`;
      if (best === null) {
        expect(result.ok, label).toBe(false);
        if (result.ok) continue;
        expect(verdictOf(result), label).toBe(trueVerdict(c));
        expect(namedPinsSuffice(c, result), `${label}: what it names suffices`).toBe(true);
        reasons.set(verdictOf(result), (reasons.get(verdictOf(result)) ?? 0) + 1);
        tally.infeasible++;
      } else {
        expect(result.ok ? "ok" : `${result.reason}`, label).toBe("ok");
        if (!result.ok) continue;
        const mine = judge(c, result.build.attachments);
        expect(mine, label).not.toBeNull();
        expect(compareJudged(mine!, best), label).toBe(0);
        tally.feasible++;
      }
      tally.compared++;
      const { profile, budgetRub, pinnedSlots } = c.input.constraints;
      if (profile === null) tally.theorycraft++;
      if (budgetRub !== undefined) tally.budget++;
      if (pinnedSlots.size > 0) tally.pins++;
      if ((c.input.presets ?? []).length > 0) tally.presets++;
      if (c.input.objective === "max-accuracy") tally.accuracy++;
    }
    // The generator has to reach every kind of case, and every failure reason the oracle can
    // tell apart, for the comparison to mean anything.
    expect(tally.compared).toBeGreaterThan(CASES * 0.8);
    for (const n of Object.values(tally)) expect(n).toBeGreaterThan(20);
    for (const reason of [
      "weapon-unavailable",
      "infeasible-budget/over-budget",
      "infeasible-budget/pins",
      "infeasible-budget/unpriced",
      "pinned-unpriced",
      "pin-conflict",
      "required-slot",
      "no-valid-combinations",
    ]) {
      expect(
        reasons.get(reason) ?? 0,
        `${reason} in ${JSON.stringify([...reasons])}`,
      ).toBeGreaterThan(0);
    }
  }, 120_000);

  // The same oracle over weapons with locked parts, half of them for a mixed goal.
  it(`keeps every lock, or says which stand in the way, on ${CASES} random weapons`, () => {
    const rnd = prng(326);
    const tally = { feasible: 0, blend: 0, unpaid: 0, budget: 0, pins: 0, alone: 0, together: 0 };
    for (let t = 0; t < CASES; t++) {
      const base = randomRecords(rnd, MAX_BUILDS);
      if (base === null || base.builds.length < 2) continue;
      const c = withLocks(base, rnd);
      const locks = locksOf(c);
      let best: Judged | null = null;
      for (const judged of buildsUnder(c, {})) {
        if (best === null || compareJudged(judged, best) < 0) best = judged;
      }
      const result = optimize(c.input);
      const label = `case ${t}`;
      if (best !== null) {
        expect(result.ok ? "ok" : result.reason, label).toBe("ok");
        if (!result.ok) continue;
        for (const [path, id] of locks) expect(result.build.attachments[path], label).toBe(id);
        const mine = judge(c, result.build.attachments);
        expect(mine, label).not.toBeNull();
        expect(compareJudged(mine!, best), label).toBe(0);
        // Nothing is left out exactly when the page's own price rule gives the same price.
        if (mine!.unknown === 0) {
          expect(result.unpricedLocks.length === 0, label).toBe(
            pagePrice(c, result.build.attachments) === mine!.known,
          );
        }
        tally.feasible++;
        if (typeof c.input.objective === "object") tally.blend++;
        if (result.unpricedLocks.length > 0) tally.unpaid++;
        if (c.input.constraints.budgetRub !== undefined) tally.budget++;
        if (c.input.constraints.pinnedSlots.size > 0) tally.pins++;
        continue;
      }
      expect(result.ok, label).toBe(false);
      if (result.ok) continue;
      expect(verdictOf(result), label).toBe(trueVerdict(c));
      if (result.reason !== "lock-conflict") continue;
      const inBudget = result.message.includes("known price");
      const enough = (path: string) =>
        buildsUnder(c, unlocked(c, new Set([...locks.keys()].filter((p) => p !== path)))).some(
          (j) => !inBudget || j.unknown === 0,
        );
      const single = [...locks.keys()].filter(enough).sort();
      expect(result.alone, label).toBe(single.length > 0);
      if (result.alone) {
        expect(result.paths, label).toEqual(single);
        tally.alone++;
        continue;
      }
      tally.together++;
      const works = (kept: readonly string[]) =>
        buildsUnder(c, unlocked(c, new Set(kept))).some((j) => !inBudget || j.unknown === 0);
      const kept = [...locks.keys()].filter((p) => !result.paths.includes(p));
      expect(works(kept), label).toBe(true);
      // Under a budget a lock can lower the price, so one more may still be possible.
      if (!inBudget) for (const p of result.paths) expect(works([...kept, p]), label).toBe(false);
    }
    expect(tally.feasible).toBeGreaterThan(CASES * 0.3);
    for (const [kind, n] of Object.entries(tally)) {
      expect(n, `${kind} in ${JSON.stringify(tally)}`).toBeGreaterThan(10);
    }
  }, 120_000);

  // The same oracle with needs on most weapons, and left-out parts and locks on half of them.
  it(`meets every need without the parts left out, or says why not, on ${CASES} random weapons`, () => {
    const rnd = prng(331);
    const tally = {
      feasible: 0,
      needs: 0,
      excluded: 0,
      locks: 0,
      budget: 0,
      alone: 0,
      together: 0,
      locksToo: 0,
    };
    const reasons = new Map<string, number>();
    for (let t = 0; t < CASES; t++) {
      const base = randomRecords(rnd, MAX_BUILDS);
      if (base === null || base.builds.length < 2) continue;
      const c = withWishes(rnd() < 0.5 ? withLocks(base, rnd) : base, rnd);
      const { needs = [], excluded, budgetRub } = c.input.constraints;
      let best: Judged | null = null;
      for (const judged of buildsUnder(c, {})) {
        if (best === null || compareJudged(judged, best) < 0) best = judged;
      }
      const result = optimize(c.input);
      const label = `case ${t}`;
      if (best !== null) {
        expect(result.ok ? "ok" : result.reason, label).toBe("ok");
        if (!result.ok) continue;
        // `judge` refuses a build that misses a need or holds a part left out.
        const mine = judge(c, result.build.attachments);
        expect(mine, label).not.toBeNull();
        expect(compareJudged(mine!, best), label).toBe(0);
        tally.feasible++;
        if (needs.length > 0) tally.needs++;
        if (excluded !== undefined) tally.excluded++;
        if (locksOf(c).size > 0) tally.locks++;
        if (budgetRub !== undefined) tally.budget++;
        continue;
      }
      expect(result.ok, label).toBe(false);
      if (result.ok) continue;
      expect(verdictOf(result), label).toBe(trueVerdict(c));
      expect(namedPinsSuffice(c, result), `${label}: what it names suffices`).toBe(true);
      reasons.set(verdictOf(result), (reasons.get(verdictOf(result)) ?? 0) + 1);
      if (result.reason !== "needs-conflict") continue;
      const priced = result.message.includes("known price");
      const { dropPins, dropLocks } = bare(c);
      const exists = (relax: Relax) =>
        buildsUnder(c, relax).some((j) => !priced || j.unknown === 0);
      const all = [...needs.keys()];
      // The locks stay unless they too stop every build.
      const kept = exists({ budget: true, dropPins, dropNeeds: new Set(all) });
      expect(result.locksToo, label).toBe(!kept);
      if (!kept) tally.locksToo++;
      const without = (drop: readonly number[]) =>
        exists({
          budget: true,
          dropPins,
          dropNeeds: new Set(drop),
          ...(kept ? {} : { dropLocks }),
        });
      const single = all.filter((i) => without([i]));
      expect(result.alone, label).toBe(single.length > 0);
      if (result.alone) {
        expect(result.needs, label).toEqual(single);
        tally.alone++;
        continue;
      }
      tally.together++;
      expect(without(result.needs), label).toBe(true);
      for (const i of result.needs) {
        expect(without(result.needs.filter((other) => other !== i)), label).toBe(false);
      }
    }
    for (const [kind, n] of Object.entries(tally)) {
      expect(n, `${kind} in ${JSON.stringify(tally)}`).toBeGreaterThan(10);
    }
    for (const reason of ["needs-conflict", "lock-conflict", "excluded-conflict", "pin-conflict"]) {
      expect(
        reasons.get(reason) ?? 0,
        `${reason} in ${JSON.stringify([...reasons])}`,
      ).toBeGreaterThan(3);
    }
  }, 120_000);
});
