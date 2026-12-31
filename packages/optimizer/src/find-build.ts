import { adaptMod, partsById, type AttachablePart } from "@tarkov/data";
import { cheapestMix, type Candidate } from "./mix.js";
import { buildProblem, type SolverPart } from "./problem.js";
import { SolveTimeout } from "./relaxed.js";
import { search } from "./search.js";
import type { BuildLimit, FindBuildInput, FindBuildResult } from "./types.js";

const DEFAULT_TIMEOUT_MS = 5000;

/**
 * What a part (or the gun) costs when the profile can't buy it at a known price: more than any
 * build's roubles, so a build has as few of them as it can, and only then is it cheap.
 */
const TO_FIND = 1e8;

/** What having no build costs: more than any build, even one with nothing for sale on it. */
const NO_BUILD = 1e11;

/** How much dearer than the cheapest the answer may be, as a share of its roubles. */
const NEAR_ENOUGH = 0.01;

/** Bits a part's needs are kept in: what a bitwise operator holds without turning negative. */
const MAX_NEEDS = 31;

/** Binary rounding, as a share of a limit. */
const ROUNDING = 1e-9;

/** A limit as a sum over the parts, scaled so that a build is over it by `base` + Σ `of(part)`. */
interface Sum {
  readonly base: number;
  readonly of: (part: AttachablePart) => number;
}

function sumOf({ stat, compare, value }: BuildLimit, weapon: FindBuildInput["weapon"]): Sum {
  const scale = (compare === "<=" ? 1 : -1) / Math.max(1, Math.abs(value));
  const recoil = weapon.baseVerticalRecoil + weapon.baseHorizontalRecoil;
  switch (stat) {
    case "ergonomics":
      return {
        base: (weapon.baseErgonomics - value) * scale,
        of: (part) => adaptMod(part).ergonomicsDelta * scale,
      };
    case "recoil":
      return {
        base: (recoil - value) * scale,
        of: (part) => adaptMod(part).recoilModifier * recoil * scale,
      };
    case "weight":
      return { base: (weapon.baseWeight - value) * scale, of: (part) => part.weight * scale };
  }
}

/** A build the search has seen. */
interface Seen extends Candidate {
  readonly parts: ReadonlySet<string>;
  readonly attachments: Readonly<Record<string, string>>;
}

/** Part of the search: the builds with every part in `on` and none in `off`. */
interface Branch {
  readonly on: readonly string[];
  readonly off: ReadonlySet<string>;
  /** No build here costs less. */
  readonly bound: number;
}

/**
 * A build that has a part from each of `needs` and is within every limit: with as few parts the
 * profile can't buy as possible, and among those within 1% of the cheapest. Or that there is
 * none, once that is proven.
 *
 * {@link search} finds the build with the lowest sum of figures, conflicts and all. So each limit
 * is given a rate, and the sum is the price plus the rates times what the build is over them by.
 * At any rates that sum is a floor under the price of every build within the limits.
 * {@link cheapestMix} picks the rates that raise the floor the most over the builds seen so far,
 * the search answers with a new build, and the two go on until the floor stops rising. A build
 * within the limits seen on the way is an answer; when the floor passes the cheapest such, the
 * rest can only be dearer, and when it passes what no build costs, there is none.
 *
 * Where a gap is left, the floor is a mix of builds, so some part is on only a share of it. The
 * builds with that part and those without it are then searched apart, the lowest floor first.
 */
export function findBuild(input: FindBuildInput): FindBuildResult {
  if (input.needs.length > MAX_NEEDS) {
    throw new RangeError(`A build can be asked for ${MAX_NEEDS} parts at most`);
  }
  const deadline = Date.now() + (input.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const { profile, limits, slotTree } = input;
  const catalog = partsById(input.parts);
  const problem = buildProblem(
    // Any objective: each run of the search replaces the figure.
    { ...input, constraints: { profile, pinnedSlots: new Map() }, objective: "min-weight" },
    catalog,
  );
  const sums = limits.map((limit) => sumOf(limit, input.weapon));
  const parts = [...problem.parts.values()].map((part) => ({
    ...part,
    available: true,
    price: Math.min(part.price, TO_FIND),
    adds: sums.map((sum) => sum.of(catalog.get(part.id)!)),
    needs: input.needs.reduce((bits, ids, i) => bits | (ids.has(part.id) ? 1 << i : 0), 0),
  }));
  const adds = new Map(parts.map((part) => [part.id, part.adds]));
  const paths =
    problem.paths.length === 0
      ? [{ presetId: null, price: TO_FIND, covers: new Map<string, number>() }]
      : problem.paths.map((path) => ({ ...path, price: Math.min(path.price, TO_FIND) }));

  /** The build of a branch with the lowest price plus `rates` times what it is over by. */
  const lowest = ({ on, off }: Branch, rates: readonly number[]): Seen | null => {
    const solver = new Map<string, SolverPart>();
    for (const part of parts) {
      if (off.has(part.id)) continue;
      const at = on.indexOf(part.id);
      solver.set(part.id, {
        ...part,
        stat: part.adds.reduce((sum, add, i) => sum + add * rates[i]!, 0),
        needs: part.needs | (at === -1 ? 0 : 1 << (input.needs.length + at)),
      });
    }
    const needs = 2 ** (input.needs.length + on.length) - 1;
    const run = { ...problem, parts: solver, paths, priceWeight: 1, needs };
    const found = search(run, slotTree, catalog, deadline);
    if (found === null) return null;
    const ids = Object.values(found.attachments);
    return {
      price: found.point.price,
      over: sums.map(({ base }, i) => {
        const over = ids.reduce((sum, id) => sum + adds.get(id)![i]!, base);
        return Math.abs(over) < ROUNDING ? 0 : over;
      }),
      parts: new Set(ids),
      attachments: found.attachments,
    };
  };

  let best: Seen | null = null;
  /** Whether a floor leaves nothing to look for: only dearer builds than the best, or none. */
  const settles = (floor: number) =>
    best === null
      ? floor > NO_BUILD / 2
      : floor >= best.price - NEAR_ENOUGH * (best.price % TO_FIND);
  const seen: Seen[] = [];
  const open: Branch[] = [{ on: [], off: new Set(), bound: Number.NEGATIVE_INFINITY }];
  let proven = true;

  /** The branch's two halves, or none when it holds nothing worth finding. */
  const explore = (branch: Branch): Branch[] => {
    const here = seen.filter(
      (b) =>
        branch.on.every((id) => b.parts.has(id)) && ![...branch.off].some((id) => b.parts.has(id)),
    );
    let { bound } = branch;
    let mix = cheapestMix(here, sums.length, NO_BUILD);
    for (;;) {
      const build = lowest(branch, mix.rates);
      if (build === null) return [];
      const floor = build.over.reduce((sum, over, i) => sum + over * mix.rates[i]!, build.price);
      bound = Math.max(bound, floor);
      if (build.over.every((over) => over <= 0) && (best === null || build.price < best.price)) {
        best = build;
      }
      if (settles(bound)) return [];
      if (floor >= mix.price - Math.max(0.01, mix.price * ROUNDING)) break;
      seen.push(build);
      here.push(build);
      mix = cheapestMix(here, sums.length, NO_BUILD);
    }
    const share = new Map<string, number>();
    for (const [i, part] of mix.shares) {
      for (const id of here[i]!.parts) share.set(id, (share.get(id) ?? 0) + part);
    }
    // The part nearest to being on half of the mix.
    const [split] = [...share]
      .map(([id, on]) => ({ id, even: Math.min(on, 1 - on) }))
      .filter(({ even }) => even > 1e-6)
      .sort((a, b) => b.even - a.even);
    if (split === undefined || input.needs.length + branch.on.length === MAX_NEEDS) {
      // The same parts, placed differently or in other numbers: nothing left to split on.
      proven = false;
      return [];
    }
    return [
      { on: branch.on, off: new Set([...branch.off, split.id]), bound },
      { on: [...branch.on, split.id], off: branch.off, bound },
    ];
  };

  try {
    while (open.length > 0) {
      open.sort((a, b) => b.bound - a.bound);
      const branch = open.pop()!;
      if (settles(branch.bound)) break;
      open.push(...explore(branch));
    }
  } catch (error) {
    if (!(error instanceof SolveTimeout)) throw error;
    proven = false;
  }
  // `explore` sets it, which control flow analysis does not see.
  const answer = best as Seen | null;
  if (answer !== null) return { ok: true, attachments: answer.attachments, proven };
  return { ok: false, reason: proven ? "none" : "not-found" };
}
