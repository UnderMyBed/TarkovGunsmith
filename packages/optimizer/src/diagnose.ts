import { slotAtPath, type AttachablePart, type SlotDef, type WeaponTree } from "@tarkov/data";
import { UNKNOWN_PRICE, type Problem, type SolverPart } from "./problem.js";
import type { Found } from "./search.js";
import { solve } from "./solve.js";
import type { OptimizationResult } from "./types.js";

type PinnedUnpriced = Extract<OptimizationResult, { reason: "pinned-unpriced" }>;

/** The refusal for pinned parts no price the profile can pay is known for. */
export function pinnedUnpriced(
  ids: readonly string[],
  catalog: ReadonlyMap<string, AttachablePart>,
): PinnedUnpriced {
  const names = ids.map((id) => catalog.get(id)!.name);
  return {
    ok: false,
    reason: "pinned-unpriced",
    itemIds: ids,
    message: `No price you can pay is known for ${names.join(", ")}. Unpin ${names.length === 1 ? "it" : "them"} or clear the budget.`,
  };
}

type Failure = Exclude<
  Extract<OptimizationResult, { ok: false }>,
  { reason: "timeout" | "weapon-unavailable" }
>;

export const rub = (amount: number): string => `₽${new Intl.NumberFormat("en-US").format(amount)}`;

/**
 * Which complete builds a message about them speaks of, to follow "complete build": the search
 * only looks at those that meet the needs and have no part left out. `""` with neither asked.
 */
function scope(problem: Problem, everything = "everything else"): string {
  if (problem.needs !== 0) return ` with ${everything} you asked for`;
  return problem.excluded.size > 0 ? " without the parts you left out" : "";
}

/**
 * The cheapest build that keeps the pins, with no budget, or `null` when there is none. Every
 * stat zeroed and every key blank rates all builds alike, so price decides, and the search has
 * no objective to bound: far faster than solving for it.
 */
export function cheapestBuild(
  problem: Problem,
  tree: WeaponTree,
  catalog: ReadonlyMap<string, AttachablePart>,
  deadline: number,
): Found | null {
  const flat = new Map<string, SolverPart>();
  for (const [id, part] of problem.parts) flat.set(id, { ...part, stat: 0, key: "" });
  return solve(
    { ...problem, budget: undefined, parts: flat, multiplier: undefined },
    tree,
    catalog,
    deadline,
  );
}

/**
 * Why no build exists, after {@link solve} found none. Each cause is tested by taking a
 * constraint away and solving again, in an order that names the one the user can act on:
 *
 * 1. the budget — a complete build exists without it. The message names the cheapest, or,
 *    when no build that keeps the pins has a known price, {@link unknownPriceVerdict}'s cause;
 * 2. the pins — a complete build exists once some pins are dropped (and the budget). Named are
 *    the pins the build that breaks the fewest breaks; dropping them is enough;
 * 3. what was asked for — the needs, the locks or the parts left out: {@link askedConflict};
 * 4. a required slot — even ignoring conflicts, nothing obtainable fills it on any path;
 * 5. scarce copies — every required slot has a part, but parts that come only with the gun
 *    are needed more often than any way to buy it supplies them;
 * 6. otherwise, every complete build has parts that clash.
 *
 * The builds 1 and 2 speak of meet the needs. The last three hold for the weapon itself, with
 * nothing asked for.
 *
 * `cheapest` is {@link cheapestBuild}'s answer, when the caller already has it.
 */
export function diagnose(
  problem: Problem,
  tree: WeaponTree,
  catalog: ReadonlyMap<string, AttachablePart>,
  deadline: number,
  known?: Found | null,
): Failure {
  const cheapest =
    problem.budget === undefined
      ? null
      : known === undefined
        ? cheapestBuild(problem, tree, catalog, deadline)
        : known;
  if (problem.budget !== undefined && cheapest !== null) {
    const price = cheapest.point.price;
    if (price < UNKNOWN_PRICE) {
      // What was asked for includes the locks.
      const locked =
        problem.needs === 0 && problem.locks.size > 0 ? " that keeps your locked parts" : "";
      const asked = scope(problem, "everything");
      const which = problem.needs === 0 && asked !== "" ? `,${asked},` : asked;
      return {
        ok: false,
        reason: "infeasible-budget",
        cause: "over-budget",
        cheapest: price,
        of: "build",
        message: `The cheapest complete build${locked}${which} costs ${rub(price)}, over the ${rub(problem.budget)} budget.`,
      };
    }
    return unknownPriceVerdict(problem, tree, catalog, deadline);
  }
  const soft = problem.pins.size > 0 ? fewestBrokenPins(problem, tree, catalog, deadline) : null;
  if (soft !== null) {
    const broken = [...problem.pins]
      .filter(([path, id]) => holdsOn(tree, soft, path, id, catalog))
      .filter(([path, id]) => (soft.attachments[path] ?? null) !== id)
      .sort(([a], [b]) => (a < b ? -1 : 1));
    // A slot pinned empty is in the way only when a need has to be met there.
    const names = broken.map(([path, id]) =>
      id === null
        ? `the empty ${slotAtPath(tree, soft.attachments, path)!.name} slot`
        : catalog.get(id)!.name,
    );
    return {
      ok: false,
      reason: "pin-conflict",
      paths: broken.map(([path]) => path),
      message: `No complete build${scope(problem)} keeps every pin. Unpin ${names.join(", ")} and run it again.`,
    };
  }
  const asked = askedConflict(problem, tree, catalog, deadline, false);
  if (asked !== null) return asked;
  const bare = { ...problem, ...NOTHING_ASKED, budget: undefined };
  const gap = requiredGap(bare);
  if (gap !== null) {
    const owner = gap.owner === "" ? tree.weaponName : catalog.get(gap.owner)!.name;
    return {
      ok: false,
      reason: "required-slot",
      slotPath: gap.path,
      message: `Nothing you can get fits the ${gap.slot.name} slot, and the ${owner} needs one.`,
    };
  }
  const scarce = scarceParts(bare, tree, catalog, deadline);
  if (scarce !== null) {
    const names = scarce.ids.map((id) => catalog.get(id)!.name);
    const list = names.join(", ");
    return {
      ok: false,
      reason: "required-slot",
      slotPath: scarce.path,
      message: scarce.alone
        ? `You can get the ${list} only with the gun, and no way to buy it comes with ${names.length === 1 ? "as many as" : "as many of each as"} a complete build needs.`
        : `You can get the ${list} only with the gun, and no way to buy it comes with enough of them together for a complete build.`,
    };
  }
  return {
    ok: false,
    reason: "no-valid-combinations",
    message: "Every complete build has parts that can't be fitted together.",
  };
}

/**
 * The build, with no budget, that breaks the fewest pins, or `null` when even breaking every
 * pin leaves none. A pinned part is placed at its own path as its pin would place it, and
 * nowhere else unless the profile can get it: dropping exactly the pins this build breaks
 * leaves a problem it solves.
 */
function fewestBrokenPins(
  problem: Problem,
  tree: WeaponTree,
  catalog: ReadonlyMap<string, AttachablePart>,
  deadline: number,
): Found | null {
  const flat = new Map<string, SolverPart>();
  for (const [id, part] of problem.parts) flat.set(id, { ...part, stat: 0, key: "" });
  return solve(
    {
      ...problem,
      budget: undefined,
      parts: flat,
      multiplier: undefined,
      rate: (_key, stat) => stat,
      softPins: true,
    },
    tree,
    catalog,
    deadline,
  );
}

/** A problem with no pins, needs or locks, and no part left out. */
const NOTHING_ASKED = {
  pins: new Map<string, string | null>(),
  locks: new Map<string, string>(),
  needs: 0,
  excluded: new Set<string>(),
} satisfies Partial<Problem>;

/**
 * The failure for needs, locks or left-out parts that stop every complete build, or `null` when
 * they are not the cause. With `priced`, only a build of known price counts. Blamed is the first
 * that a build exists without:
 *
 * 1. the needs, with the pins dropped;
 * 2. the locks, with the pins dropped;
 * 3. the needs, with the pins and the locks dropped: needs and locks each stop every build;
 * 4. the parts left out, with the pins, needs and locks all kept or all dropped.
 */
function askedConflict(
  problem: Problem,
  tree: WeaponTree,
  catalog: ReadonlyMap<string, AttachablePart>,
  deadline: number,
  priced: boolean,
): Failure | null {
  const works = (change: Partial<Problem>): boolean => {
    const found = cheapestBuild({ ...problem, ...change }, tree, catalog, deadline);
    return found !== null && (!priced || found.point.price < UNKNOWN_PRICE);
  };
  const known = priced ? " with a known price" : "";
  const { locks } = problem;
  const { pins } = NOTHING_ASKED;

  const needsConflict = (kept: Partial<Problem>, locksToo: boolean): Failure | null => {
    const all = Array.from({ length: 32 - Math.clz32(problem.needs) }, (_, i) => i);
    const undo = toUndo(all, (left) =>
      works({ ...kept, pins, needs: left.reduce((bits, i) => bits | (1 << i), 0) }),
    );
    if (undo === null) return null;
    return {
      ok: false,
      reason: "needs-conflict",
      needs: undo.items,
      alone: undo.alone,
      locksToo,
      message: `No complete build${known} has everything you asked for.`,
    };
  };

  const lockConflict = (): Failure | null => {
    const undo = toUndo([...locks.keys()].sort(), (left) =>
      works({ pins, locks: new Map(left.map((path) => [path, locks.get(path)!])) }),
    );
    if (undo === null) return null;
    const { items: paths, alone } = undo;
    const names = [...new Set(paths.map((p) => catalog.get(locks.get(p)!)?.name ?? locks.get(p)!))];
    const oneOf = alone && names.length > 1 ? "one of " : "";
    const which = priced && scope(problem) !== "" ? `${known} and` : known;
    const fix = `Unlock ${oneOf}${names.join(", ")} and run it again.`;
    return {
      ok: false,
      reason: "lock-conflict",
      paths,
      alone,
      message: `No complete build${which}${scope(problem)} keeps every locked part. ${fix}`,
    };
  };

  const excludedConflict = (): Failure | null => {
    if (problem.excluded.size === 0) return null;
    if (!works({ excluded: NOTHING_ASKED.excluded }) && !works(NOTHING_ASKED)) return null;
    return {
      ok: false,
      reason: "excluded-conflict",
      message: `Every complete build${known} needs a part you left out.`,
    };
  };

  return (
    needsConflict({}, false) ??
    lockConflict() ??
    (locks.size > 0 ? needsConflict({ locks: NOTHING_ASKED.locks }, true) : null) ??
    excludedConflict()
  );
}

/**
 * Which of `all` to undo for a build to exist, where `works` says whether one does with only
 * those given kept: each that is enough to undo `alone`, or, when none is, a set to undo
 * together, found by keeping each in turn that the ones already kept leave room for. `null`
 * when undoing them all does not help.
 */
function toUndo<T>(
  all: readonly T[],
  works: (kept: readonly T[]) => boolean,
): { items: readonly T[]; alone: boolean } | null {
  if (all.length === 0 || !works([])) return null;
  const single = all.filter((item) => works(all.filter((other) => other !== item)));
  if (single.length > 0) return { items: single, alone: true };
  const kept: T[] = [];
  const items = all.filter((item) => {
    if (!works([...kept, item])) return true;
    kept.push(item);
    return false;
  });
  return { items, alone: false };
}

/** The refusal for builds that keep the pins having no known price. */
export const keepsPins = (problem: Problem): string =>
  `No complete build${scope(problem)} that keeps your pins has a known price on this profile, so none can be shown to fit a budget.`;

/**
 * Why no build that keeps the pins has a known price, when none does, by what the user can
 * change:
 *
 * 1. pinned parts nobody prices: the cheapest build with those pins dropped has a known price.
 *    Named are the ones that build has a slot for — the rest hold nowhere on it, so they are
 *    no obstacle and stay;
 * 2. other pins: a build of known price exists with no pins at all. Named are the pins the
 *    cheapest such build breaks — lifting them lets it stand;
 * 3. the needs, the locks or the parts left out, when lifting some gives a build of known price;
 * 4. otherwise the profile: pinned or not, no complete build has a known price.
 */
export function unknownPriceVerdict(
  problem: Problem,
  tree: WeaponTree,
  catalog: ReadonlyMap<string, AttachablePart>,
  deadline: number,
): Failure {
  const unpriced = unpricedPins(problem);
  if (unpriced.size > 0) {
    const pins = new Map(problem.pins);
    for (const path of unpriced.keys()) pins.delete(path);
    const freed = cheapestBuild({ ...problem, pins }, tree, catalog, deadline);
    // A pinned part skips the availability gate, so with its pin dropped there may be no build.
    if (freed !== null && freed.point.price < UNKNOWN_PRICE) {
      const needed = [...unpriced].filter(([path, id]) => holdsOn(tree, freed, path, id, catalog));
      return pinnedUnpriced([...new Set(needed.map(([, id]) => id))], catalog);
    }
  }
  if (problem.pins.size > 0) {
    const free = cheapestBuild({ ...problem, pins: new Map() }, tree, catalog, deadline);
    if (free !== null && free.point.price < UNKNOWN_PRICE) {
      const broken = [...problem.pins]
        .filter(([path, id]) => holdsOn(tree, free, path, id, catalog))
        .filter(([path, id]) => (free.attachments[path] ?? null) !== id)
        .map(([path]) => path);
      return {
        ok: false,
        reason: "infeasible-budget",
        cause: "pins",
        paths: broken,
        message: keepsPins(problem),
      };
    }
  }
  const asked = askedConflict(problem, tree, catalog, deadline, true);
  if (asked !== null) return asked;
  return {
    ok: false,
    reason: "infeasible-budget",
    cause: "unpriced",
    message:
      problem.pins.size > 0
        ? "Pinned or not, no complete build has a known price on this profile, so none can be shown to fit a budget."
        : "No complete build has a known price on this profile, so none can be shown to fit a budget.",
  };
}

/**
 * Whether the pin `path` → `id` would bind `found`: the build has a slot at that path and the
 * slot can do what the pin asks — take the part, or (for `null`) be left empty.
 */
function holdsOn(
  tree: WeaponTree,
  found: Found,
  path: string,
  id: string | null,
  catalog: ReadonlyMap<string, AttachablePart>,
): boolean {
  const slot = slotAtPath(tree, found.attachments, path);
  if (slot === null) return false;
  return id === null ? !slot.required : slot.allowedItemIds.has(id) && catalog.has(id);
}

/**
 * The pins, path → part, whose part has no price the profile can pay and comes with no way to
 * buy the gun at a known price, at a path some build has and whose slot there takes the part:
 * the pins that can leave a build's price unknown. A preset of unknown price that comes with
 * the part does not price it: a build bought that way has no known price either.
 */
export function unpricedPins(problem: Problem): Map<string, string> {
  const found = new Map<string, string>();
  for (const [path, id] of problem.pins) {
    const part = id === null ? undefined : problem.parts.get(id);
    if (part === undefined || part.price < UNKNOWN_PRICE) continue;
    if (problem.paths.some((p) => p.price < UNKNOWN_PRICE && (p.covers.get(part.id) ?? 0) > 0)) {
      continue;
    }
    if (slotsAt(problem, path).some((slot) => slot.allowedItemIds.includes(part.id))) {
      found.set(path, part.id);
    }
  }
  return found;
}

/** Every slot some build can have at `path`: the path's segments followed through each part. */
function slotsAt(problem: Problem, path: string): SlotDef[] {
  let slots: readonly SlotDef[] = problem.rootSlots;
  let here: SlotDef[] = [];
  for (const segment of path.split("/")) {
    here = slots.filter((s) => s.nameId === segment);
    slots = here.flatMap((s) =>
      s.allowedItemIds.flatMap((id) => problem.parts.get(id)?.slots ?? []),
    );
  }
  return here;
}

/**
 * When no build exists even with conflicts ignored, yet every required slot has something to
 * fill it ({@link requiredGap} found none empty), the short supply is copies: parts nobody
 * sells that only the presets supply. `alone` names the parts short even with every other such
 * part to be had freely — no way to buy the gun comes with enough of each. When none is, the
 * shortage is joint (each preset short of one or another), and every such part is named.
 * `null` when conflicts are the cause after all.
 */
function scarceParts(
  problem: Problem,
  tree: WeaponTree,
  catalog: ReadonlyMap<string, AttachablePart>,
  deadline: number,
): { ids: string[]; alone: boolean; path: string } | null {
  const loose = new Map<string, SolverPart>();
  for (const [id, part] of problem.parts) {
    loose.set(id, { ...part, conflictingItems: [], conflictingSlotIds: [] });
  }
  // `resolveBuild` reads conflicts from the catalog: without them it reports none.
  const none = new Map<string, AttachablePart>();
  for (const [id, part] of catalog) {
    none.set(id, { ...part, conflictingItems: [], conflictingSlotIds: [] });
  }
  const free = (parts: ReadonlyMap<string, SolverPart>) =>
    solve({ ...problem, parts }, tree, none, deadline) !== null;
  if (free(loose)) return null;
  const candidates = [...loose.values()].filter(
    (p) => !p.available && problem.paths.some((path) => (path.covers.get(p.id) ?? 0) > 0),
  );
  const short = candidates.filter((c) => {
    const others = new Map(loose);
    for (const o of candidates) if (o !== c) others.set(o.id, { ...o, available: true });
    return !free(others);
  });
  const ids = (short.length > 0 ? short : candidates).map((c) => c.id);
  return { ids, alone: short.length > 0, path: requiredPathTo(problem, new Set(ids)) };
}

/**
 * The first required slot that takes one of `ids`, breadth first from the weapon through the
 * slots every build fills (required through required). One exists: with the pins and conflicts
 * gone, only those slots can make a build need a part, and at least one part
 * {@link scarceParts} names is one that every build needs.
 */
function requiredPathTo(problem: Problem, ids: ReadonlySet<string>): string {
  const queue: [readonly SlotDef[], string][] = [[problem.rootSlots, ""]];
  const seen = new Set<string>();
  for (;;) {
    const [slots, base] = queue.shift()!;
    for (const slot of slots.filter((s) => s.required)) {
      const at = base === "" ? slot.nameId : `${base}/${slot.nameId}`;
      if (slot.allowedItemIds.some((id) => ids.has(id))) return at;
      for (const id of slot.allowedItemIds) {
        const part = problem.parts.get(id);
        if (part === undefined || seen.has(id)) continue;
        seen.add(id);
        queue.push([part.slots, at]);
      }
    }
  }
}

/**
 * The required slot that leaves the problem without a build even when conflicts are ignored,
 * or `null` when such a build exists. Starting at the weapon, it descends while the slot has
 * exactly one part anything could fill it with, so a chain (a receiver whose barrel cannot be
 * had) names the slot that is really empty.
 */
function requiredGap(problem: Problem): { slot: SlotDef; path: string; owner: string } | null {
  const fillable = problem.paths.map((path) => {
    const obtainable = (id: string) => {
      const part = problem.parts.get(id);
      return part !== undefined && (part.available || (path.covers.get(id) ?? 0) > 0);
    };
    const memo = new Map<string, boolean>();
    const partOk = (id: string): boolean => {
      const hit = memo.get(id);
      if (hit !== undefined) return hit;
      memo.set(id, false);
      const ok = problem.parts.get(id)!.slots.every((slot) => slotOk(slot));
      memo.set(id, ok);
      return ok;
    };
    const slotOk = (slot: SlotDef): boolean =>
      !slot.required || slot.allowedItemIds.some((id) => obtainable(id) && partOk(id));
    return { obtainable, slotOk };
  });
  if (fillable.some((f) => problem.rootSlots.every(f.slotOk))) return null;
  const failsEverywhere = (slot: SlotDef) => fillable.every((f) => !f.slotOk(slot));
  // Each path fails somewhere; name the slot they all fail at, else the first path's.
  let slot =
    problem.rootSlots.find(failsEverywhere) ??
    problem.rootSlots.find((s) => !fillable[0]!.slotOk(s))!;
  let path = slot.nameId;
  let owner = "";
  for (;;) {
    const candidates = slot.allowedItemIds.filter((id) => fillable.some((f) => f.obtainable(id)));
    const deeper =
      candidates.length === 1
        ? problem.parts.get(candidates[0]!)!.slots.find(failsEverywhere)
        : undefined;
    if (deeper === undefined) return { slot, path, owner };
    owner = candidates[0]!;
    slot = deeper;
    path = `${path}/${deeper.nameId}`;
  }
}
