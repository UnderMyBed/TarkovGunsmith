import { resolveBuild, type AttachablePart, type WeaponTree } from "@tarkov/data";
import type { Point } from "./frontier.js";
import type { Problem, SolverPath } from "./problem.js";
import {
  attachmentsOf,
  deriveMemo,
  freshMemo,
  indexGraph,
  relaxedBest,
  type Constraints,
  type Memo,
} from "./relaxed.js";

export interface Found {
  readonly point: Point;
  readonly pathIndex: number;
  readonly attachments: Readonly<Record<string, string>>;
}

/** What a split adds to a node's constraints. */
type Added = { readonly [K in keyof Constraints]?: readonly string[] };

/** A whole build of a node, clashes ignored. */
type Root = Pick<Found, "point" | "pathIndex">;

interface Node {
  readonly cons: Constraints;
  readonly memo: Memo;
  /** The weapon paths it looks at, by index. */
  readonly ways: readonly number[];
  /** Its builds that meet the needs, on those paths. */
  readonly roots: readonly Root[];
}

/** A path as cheap as the cheapest, with every part any of them supplies: none beats it. */
function bestOfAll(paths: readonly SolverPath[]): SolverPath {
  return {
    presetId: null,
    price: Math.min(...paths.map((path) => path.price)),
    covers: new Map(paths.flatMap((path) => [...path.covers])),
  };
}

/**
 * Real objective figure (and price, where the problem weighs it in), then price, then part count.
 * MOA ties are compared with a tolerance. With `wholeStats`, the stat, which settles all three,
 * then what is in the place of price; both exactly.
 */
export function compareRoots(problem: Problem, a: Point, b: Point): number {
  if (problem.wholeStats === true) return a.stat - b.stat || a.price - b.price;
  const { priceWeight = 0 } = problem;
  const ra = problem.rate(a.key, a.stat) + priceWeight * a.price;
  const rb = problem.rate(b.key, b.stat) + priceWeight * b.price;
  // MOA is a product of floats: two barrels that tie exactly can differ in the last bit.
  if (Math.abs(ra - rb) > 1e-9 * Math.max(1, Math.abs(ra), Math.abs(rb))) return ra < rb ? -1 : 1;
  if (a.price !== b.price) return a.price < b.price ? -1 : 1;
  return a.count - b.count;
}

/**
 * Finds the best build, exactly: best figure, then cheapest, then fewest parts. `null` when no
 * build is possible. With a `cap`, among the builds whose price sums to at most that. A part may
 * add less than nothing to the price, so a half-filled build over the cap can still end under it:
 * only whole builds are held to it.
 *
 * Each node of a best-first search holds a set of constraints and the best build that
 * {@link relaxedBest} finds under them on any weapon path — a build that may break a part
 * conflict, or use more copies of a preset's part than the preset supplies, because the DP
 * does not see either. That relaxed best is a lower bound for every build the node allows. The
 * node with the lowest bound is taken next; if its build breaks nothing, no other node can beat
 * it, and it is the answer. Otherwise the node is split so that every valid build it allowed
 * stays allowed in some child and the broken build in none:
 *
 * - two parts clash by `conflictingItems`: of two sets of parts that all clash with each other,
 *   one holding each of the two, either none of the first is on the build or none of the second;
 * - a part blocks the slot another sits in: either no part that blocks the slot is on the build,
 *   or the slot holds nothing but one of those;
 * - two copies of one part clash: at most one copy;
 * - a part blocks the slot one of its own copies sits in: either that copy is not there, or
 *   there is only one copy;
 * - a preset's part is used more often than the preset supplies: count its copies from then on.
 *
 * Conflicts are read with `@tarkov/data`'s `resolveBuild`, the rule the Builder flags builds by.
 *
 * With `wholeStats`, where a path seldom changes more than which of two equal builds is cheaper,
 * nodes are first tried on one path no worse than any ({@link bestOfAll}), and on the real ones
 * only when nothing else on their best build is left to split.
 *
 * No node depends on the cap, so a searcher asked again with another cap starts from the same
 * first node, the one that takes longest. The nodes below it are not kept between askings: on the
 * largest weapons they would take hundreds of megabytes of a player's memory.
 */
export function searcher(
  asked: Problem,
  tree: WeaponTree,
  catalog: ReadonlyMap<string, AttachablePart>,
): (deadline: number, cap?: number) => Found | null {
  const real = [...asked.paths.keys()];
  const pooled = asked.wholeStats === true && real.length > 1;
  const problem = pooled ? { ...asked, paths: [...asked.paths, bestOfAll(asked.paths)] } : asked;
  const index = indexGraph(problem);
  const clashes = new Map<string, Set<string>>();
  for (const id of problem.parts.keys()) clashes.set(id, new Set());
  for (const part of problem.parts.values()) {
    for (const other of part.conflictingItems) {
      if (other === part.id || !problem.parts.has(other)) continue;
      clashes.get(part.id)!.add(other);
      clashes.get(other)!.add(part.id);
    }
  }
  const supplied = new Set(problem.paths.flatMap((path) => [...path.covers.keys()]));
  const inPlay = (id: string, forbidden: ReadonlySet<string>) =>
    (problem.parts.get(id)!.available || supplied.has(id)) &&
    !problem.excluded.has(id) &&
    !forbidden.has(id);

  /**
   * Two sets of parts that all clash with each other, `a` in the first and `b` in the second. The
   * larger both are, the fewer splits it takes to keep the two kinds apart: it starts from all that
   * clashes with either, and drops the part that misses the most of the other set until none does.
   */
  const clashingSets = (a: string, b: string, forbidden: ReadonlySet<string>) => {
    const around = (id: string, keep: string) =>
      [...clashes.get(id)!].filter((other) => other === keep || inPlay(other, forbidden));
    const sets = [around(b, a), around(a, b)] as const;
    for (;;) {
      let worst: { set: string[]; at: number; missed: number } | null = null;
      for (const [set, other] of [sets, [sets[1], sets[0]] as const]) {
        for (const [at, id] of set.entries()) {
          const met = clashes.get(id)!;
          const missed = other.filter((o) => !met.has(o)).length / other.length;
          if (missed > (worst?.missed ?? 0)) worst = { set, at, missed };
        }
      }
      if (worst === null) return sets;
      worst.set.splice(worst.at, 1);
    }
  };

  const slotAllowed = new Map<string, readonly string[]>();
  for (const slot of problem.rootSlots) slotAllowed.set(slot.id, slot.allowedItemIds);
  for (const part of problem.parts.values()) {
    for (const slot of part.slots) slotAllowed.set(slot.id, slot.allowedItemIds);
  }

  const nodeAt = (
    cons: Constraints,
    memo: Memo,
    ways: readonly number[],
    deadline: number,
  ): Node => ({
    cons,
    memo,
    ways,
    roots: ways.flatMap((pathIndex) =>
      relaxedBest(problem, index, cons, pathIndex, memo, deadline)
        .filter((point) => (point.needs & problem.needs) === problem.needs)
        .map((point) => ({ point, pathIndex })),
    ),
  });

  /** What splits a node on its best build, or `null` when that build breaks nothing. */
  const splitOn = (
    attachments: Found["attachments"],
    pathIndex: number,
    { tracked, forbidden }: Constraints,
  ): readonly Added[] | null => {
    const clash = resolveBuild(tree, attachments, catalog).conflicts[0];
    if (clash === undefined) {
      if (pathIndex === real.length) return null;
      const copies = new Map<string, number>();
      for (const id of Object.values(attachments)) copies.set(id, (copies.get(id) ?? 0) + 1);
      const over = [...problem.paths[pathIndex]!.covers]
        .filter(([id, n]) => (copies.get(id) ?? 0) > n && !tracked.has(id))
        .map(([id]) => id);
      return over.length === 0 ? null : [{ tracked: over }];
    }
    if (clash.a.itemId === clash.b.itemId) {
      const id = clash.a.itemId;
      const once = { limited: [id] };
      return clash.kind === "slot" ? [{ slotForbidden: [`${clash.slotId!}#${id}`] }, once] : [once];
    }
    if (clash.kind === "item") {
      const [one, other] = clashingSets(clash.a.itemId, clash.b.itemId, forbidden);
      return [{ forbidden: one }, { forbidden: other }];
    }
    const slot = clash.slotId!;
    const blocks = (id: string) => problem.parts.get(id)!.conflictingSlotIds.includes(slot);
    // Where the part in the slot blocks it too, only `a` tells the two apart.
    const blockers = blocks(clash.b.itemId)
      ? [clash.a.itemId]
      : [...problem.parts.keys()].filter(blocks);
    const others = slotAllowed.get(slot)!.filter((id) => !blockers.includes(id));
    return [{ forbidden: blockers }, { slotForbidden: others.map((id) => `${slot}#${id}`) }];
  };

  const childOf = ({ cons, memo, ways }: Node, add: Added, deadline: number): Node => {
    const { forbidden = [], slotForbidden = [], tracked = [], limited = [] } = add;
    const slots = slotForbidden.map((entry) => entry.split("#")[0]!);
    return nodeAt(
      {
        forbidden: new Set([...cons.forbidden, ...forbidden]),
        slotForbidden: new Set([...cons.slotForbidden, ...slotForbidden]),
        tracked: new Set([...cons.tracked, ...tracked]),
        limited: new Set([...cons.limited, ...limited]),
      },
      deriveMemo(memo, index, [...forbidden, ...tracked, ...limited], slots),
      ways,
      deadline,
    );
  };

  let first: Node | null = null;
  return (deadline, cap = Number.POSITIVE_INFINITY) => {
    if (first === null) {
      const none = new Set<string>();
      const cons = { forbidden: none, slotForbidden: none, tracked: none, limited: none };
      const onReal = nodeAt(cons, freshMemo(problem), real, deadline);
      // What the real paths came to is in the memo, for the nodes that go back to them.
      first = pooled ? nodeAt(cons, onReal.memo, [real.length], deadline) : onReal;
    }
    const open: { readonly node: Node; readonly best: Root }[] = [];
    const push = (node: Node) => {
      let best: Root | null = null;
      for (const root of node.roots) {
        if (root.point.price > cap) continue;
        if (best === null || compareRoots(problem, root.point, best.point) < 0) best = root;
      }
      if (best !== null) open.push({ node, best });
    };
    push(first);
    while (open.length > 0) {
      let at = 0;
      for (let i = 1; i < open.length; i++) {
        if (compareRoots(problem, open[i]!.best.point, open[at]!.best.point) < 0) at = i;
      }
      const { node, best } = open.splice(at, 1)[0]!;
      problem.tick?.();
      const attachments = attachmentsOf(problem, best.point);
      const split = splitOn(attachments, best.pathIndex, node.cons);
      if (split !== null) for (const add of split) push(childOf(node, add, deadline));
      else if (best.pathIndex < real.length) return { ...best, attachments };
      else push(nodeAt(node.cons, node.memo, real, deadline));
    }
    return null;
  };
}

/** One {@link searcher} asked once, with no cap. */
export function search(
  problem: Problem,
  tree: WeaponTree,
  catalog: ReadonlyMap<string, AttachablePart>,
  deadline: number,
): Found | null {
  return searcher(problem, tree, catalog)(deadline);
}
