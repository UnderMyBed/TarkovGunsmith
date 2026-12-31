/** One build as {@link cheapestMix} sees it. */
export interface Candidate {
  readonly price: number;
  /** How far it is over each limit; negative when it has room to spare. */
  readonly over: readonly number[];
}

export interface Mix {
  /** What the mix costs. */
  readonly price: number;
  /** What one unit over each limit is worth at that price: never negative. */
  readonly rates: readonly number[];
  /** Candidate index → its share of the mix. The shares sum to at most 1. */
  readonly shares: ReadonlyMap<number, number>;
}

/** Smaller than any real difference in price, in roubles. */
const EPSILON = 1e-7;

/**
 * The cheapest mix of `candidates` (shares of each, summing to 1) that is within every limit on
 * average, where a share of no build at all costs `noBuild`. This is the linear program behind
 * {@link findBuild}: its `rates` are the prices at which the limits are worth keeping, and no
 * mix of candidates is cheaper than one build that beats it at those rates.
 *
 * A plain simplex on a dense table: one row per limit and one for the shares. There are at most
 * a handful of limits and some dozens of candidates. Bland's rule keeps it from cycling.
 */
export function cheapestMix(
  candidates: readonly Candidate[],
  limits: number,
  noBuild: number,
): Mix {
  const n = candidates.length;
  // Columns: the candidates, the room left under each limit, no build, and the right-hand side.
  const last = n + limits + 1;
  const rows: number[][] = Array.from({ length: limits }, (_, i) => [
    ...candidates.map((c) => c.over[i]!),
    ...Array.from({ length: limits }, (_, j) => (i === j ? 1 : 0)),
    0,
    0,
  ]);
  rows.push([...candidates.map(() => 1), ...Array<number>(limits).fill(0), 1, 1]);
  // It starts from no build at all.
  const basis = rows.map((_, i) => n + i);
  const reduced = [
    ...candidates.map((c) => c.price - noBuild),
    ...Array<number>(limits + 1).fill(0),
    -noBuild,
  ];

  for (;;) {
    const entering = reduced.findIndex((r, j) => j < last && r < -EPSILON);
    if (entering === -1) break;
    // The shares' row bounds every candidate, so some row always leaves.
    let leaving = limits;
    let least = Number.POSITIVE_INFINITY;
    rows.forEach((row, i) => {
      if (row[entering]! <= 1e-12) return;
      const ratio = row[last]! / row[entering]!;
      if (ratio < least || (ratio === least && basis[i]! < basis[leaving]!)) {
        least = ratio;
        leaving = i;
      }
    });
    const pivot = rows[leaving]!;
    const by = pivot[entering]!;
    for (let j = 0; j <= last; j++) pivot[j]! /= by;
    for (const row of [...rows, reduced]) {
      const factor = row[entering]!;
      if (row === pivot || factor === 0) continue;
      for (let j = 0; j <= last; j++) row[j]! -= factor * pivot[j]!;
    }
    basis[leaving] = entering;
  }

  const shares = new Map<number, number>();
  basis.forEach((column, i) => {
    if (column < n) shares.set(column, rows[i]![last]!);
  });
  return {
    price: -reduced[last]!,
    rates: reduced.slice(n, n + limits).map((r) => Math.max(0, r)),
    shares,
  };
}
