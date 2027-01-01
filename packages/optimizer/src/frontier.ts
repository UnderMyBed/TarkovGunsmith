import type { Problem, SolverPart, SolverPath } from "./problem.js";
import { paying, UNKNOWN_PRICE } from "./problem.js";

/**
 * One way to fill part of the tree: its summed objective figure, price and part count, the
 * dispersion key it carries (max-accuracy), the copies it holds of counted parts, and how to
 * read back which parts it chose.
 */
export interface Point {
  readonly stat: number;
  readonly price: number;
  readonly count: number;
  /** `""` until a part that sets the dispersion is in it. */
  readonly key: string;
  /** The needs its parts meet: every {@link SolverPart.needs} in it together. */
  readonly needs: number;
  /**
   * Copies of counted parts: `id` → copies nobody pinned, `id!` → all copies. Capped at the
   * path's cover for that part, since every copy past the cover is paid for as it is added.
   */
  readonly counts: ReadonlyMap<string, number> | null;
  readonly how: How;
}

export type How =
  | { readonly t: "none" }
  | { readonly t: "sum"; readonly a: Point; readonly b: Point }
  | { readonly t: "slot"; readonly itemId: string | null; readonly inner: Point | null };

/** What combining two points needs to know beyond the points. */
export interface FrontierContext {
  readonly budget: number | undefined;
  readonly priceWeight: number;
  readonly priceInStat?: Problem["priceInStat"];
  readonly path: SolverPath;
  /** Parts allowed at most once in the build. */
  readonly limited: ReadonlySet<string>;
  readonly parts: ReadonlyMap<string, SolverPart>;
}

/** Whether a price is known and inside the budget. */
export function fits(price: number, budget: number | undefined): boolean {
  return budget === undefined || (price <= budget && price < UNKNOWN_PRICE);
}

/** What points are told apart by before they are weighed: the same in all three, or not at all. */
type Kind = Pick<Point, "key" | "needs" | "counts">;

const kindId = ({ key, needs, counts }: Kind): string => {
  if (counts === null) return `${key}~${needs}`;
  const copies = [...counts].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, n]) => `${id}:${n}`);
  return `${key}~${needs}|${copies.join(",")}`;
};

/** The points of each kind, in the order given. */
function byKind(points: readonly Point[]): (Kind & { readonly points: Point[] })[] {
  const kinds = new Map<string, Kind & { readonly points: Point[] }>();
  for (const x of points) {
    const id = kindId(x);
    const same = kinds.get(id);
    if (same === undefined)
      kinds.set(id, { key: x.key, needs: x.needs, counts: x.counts, points: [x] });
    else same.points.push(x);
  }
  return [...kinds.values()];
}

/**
 * The candidates of one kind worth keeping so far: the best at each price with a budget, the best
 * of all without. A candidate is a pair of points, or one alone. It becomes a new point only if it
 * is kept to the end, which most are not.
 */
class Best {
  private readonly at = new Map<number, number>();
  private readonly cost: number[] = [];
  private readonly price: number[] = [];
  private readonly count: number[] = [];
  private readonly a: Point[] = [];
  private readonly b: (Point | null)[] = [];

  constructor(
    private readonly kind: Kind,
    private readonly perPrice: boolean,
  ) {}

  offer(cost: number, price: number, count: number, a: Point, b: Point | null): void {
    const place = this.perPrice ? price : 0;
    let i = this.at.get(place);
    if (i === undefined) this.at.set(place, (i = this.at.size));
    else {
      const had = this.cost[i]!;
      if (cost > had) return;
      if (cost === had) {
        if (price > this.price[i]!) return;
        if (price === this.price[i]! && count >= this.count[i]!) return;
      }
    }
    this.cost[i] = cost;
    this.price[i] = price;
    this.count[i] = count;
    this.a[i] = a;
    this.b[i] = b;
  }

  /** Every candidate that no cheaper one matches, cheapest first. */
  kept(out: Point[]): void {
    let least = Number.POSITIVE_INFINITY;
    for (const [, i] of [...this.at].sort(([x], [y]) => x - y)) {
      if (this.cost[i]! >= least) continue;
      least = this.cost[i]!;
      const a = this.a[i]!;
      const b = this.b[i]!;
      out.push(
        b === null
          ? a
          : {
              // At each price the cost is the stat, with what copies past a cover add to it.
              stat: this.perPrice ? least : a.stat + b.stat,
              price: this.price[i]!,
              count: this.count[i]!,
              ...this.kind,
              how: { t: "sum", a, b },
            },
      );
    }
  }
}

/**
 * The points worth keeping, from points that all fit the budget. Points that differ in key,
 * needs or counts are not weighed against each other. Within a group: with no budget, only the
 * best by stat (plus price, times `priceWeight`), then price, then count; with a budget, every
 * point no cheaper point matches on stat: the (price, stat) Pareto frontier.
 */
export function prune(
  points: readonly Point[],
  budget: number | undefined,
  priceWeight = 0,
): Point[] {
  const weight = budget === undefined ? priceWeight : 0;
  const out: Point[] = [];
  for (const { points: same, ...kind } of byKind(points)) {
    const best = new Best(kind, budget !== undefined);
    for (const x of same) best.offer(x.stat + weight * x.price, x.price, x.count, x, null);
    best.kept(out);
  }
  return out;
}

/**
 * Every pairing of a point from `as` with one from `bs`, pruned: the two halves of the tree
 * filled together. Pairings that don't meet all of `must` are left out. A pairing that puts a
 * second dispersion part on the build throws, because `weaponSpec` and the MOA objective both
 * assume one; `pnpm verify:upstream` checks no weapon can mount two barrels.
 */
export function combine(
  as: readonly Point[],
  bs: readonly Point[],
  ctx: FrontierContext,
  must = 0,
): Point[] {
  const { budget } = ctx;
  const weight = budget === undefined ? ctx.priceWeight : 0;
  const bests = new Map<string, Best>();
  const bKinds = byKind(bs);
  for (const a of byKind(as)) {
    for (const b of bKinds) {
      if (a.key !== "" && b.key !== "") {
        throw new Error(`two parts set the dispersion of one build: ${a.key} and ${b.key}`);
      }
      const needs = a.needs | b.needs;
      if ((needs & must) !== must) continue;
      const merged = mergeCounts(a, b, ctx);
      if (merged === null) continue;
      const kind = { key: a.key === "" ? b.key : a.key, needs, counts: merged.counts };
      const id = kindId(kind);
      let best = bests.get(id);
      if (best === undefined) bests.set(id, (best = new Best(kind, budget !== undefined)));
      const { extra } = merged;
      for (const x of a.points) {
        for (const y of b.points) {
          const price = x.price + y.price + extra.price;
          if (!fits(price, budget)) continue;
          best.offer(x.stat + y.stat + extra.stat + weight * price, price, x.count + y.count, x, y);
        }
      }
    }
  }
  const out: Point[] = [];
  for (const best of bests.values()) best.kept(out);
  return out;
}

/**
 * The counted copies of `a` and `b` together, and what the copies past a path's cover cost,
 * or `null` when they cannot be together: a limited part twice, or an unpinned copy of a
 * part nobody sells past what the path supplies.
 */
function mergeCounts(
  a: Pick<Point, "counts">,
  b: Pick<Point, "counts">,
  ctx: FrontierContext,
): { counts: ReadonlyMap<string, number> | null; extra: Pick<Point, "stat" | "price"> } | null {
  const extra = { stat: 0, price: 0 };
  if (b.counts === null) return { counts: a.counts, extra };
  if (a.counts === null) return { counts: b.counts, extra };
  const counts = new Map(a.counts);
  for (const [id, bUnpinned] of b.counts) {
    if (id.endsWith("!")) continue;
    const unpinned = (counts.get(id) ?? 0) + bUnpinned;
    const all = (counts.get(`${id}!`) ?? 0) + b.counts.get(`${id}!`)!;
    if (ctx.limited.has(id) && all > 1) return null;
    const cover = ctx.path.covers.get(id) ?? 0;
    if (cover > 0) {
      const part = ctx.parts.get(id)!;
      if (unpinned > cover && !part.available) return null;
      // Each copy past the cover is bought: at its price, or at an unknown one for a pinned
      // copy of a part nobody sells.
      const one = paying(ctx, part.available ? part.price : UNKNOWN_PRICE);
      const past = Math.max(0, all - cover);
      extra.stat += past * one.stat;
      extra.price += past * one.price;
      counts.set(id, Math.min(unpinned, cover));
      counts.set(`${id}!`, Math.min(all, cover));
    } else {
      // Not supplied on this path: each copy was priced where it was placed.
      counts.set(id, unpinned);
      counts.set(`${id}!`, all);
    }
  }
  return { counts, extra };
}
