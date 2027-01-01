/** One axis of the chart: the range it covers and where its labels go. */
export interface Axis {
  readonly min: number;
  readonly max: number;
  readonly ticks: readonly number[];
}

const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500];

/**
 * An axis around `values`, from one round number to another, in at most `most` steps. It has room
 * at both ends, so no point sits on the edge, except at 0: no figure shown goes below it.
 */
export function axisOf(values: readonly number[], most: number): Axis {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const room = Math.max((high - low) * 0.12, 1);
  const ends = (s: number) =>
    [Math.max(0, Math.floor((low - room) / s)), Math.ceil((high + room) / s)] as const;
  const step =
    STEPS.find((s) => {
      const [from, to] = ends(s);
      return to - from <= most;
    }) ?? 1000;
  const [from, to] = ends(step);
  const ticks = Array.from({ length: to - from + 1 }, (_, i) => (from + i) * step);
  return { min: from * step, max: to * step, ticks };
}

/** Where `value` sits on the axis, in percent of its length. */
export function positionOn(axis: Axis, value: number): number {
  return ((value - axis.min) / (axis.max - axis.min)) * 100;
}

/** A place on the plot, in percent from its left and its top. */
export interface Place {
  readonly x: number;
  readonly y: number;
}

type Box = readonly [left: number, top: number, right: number, bottom: number];

/** The plot at its smallest, in px. Labels that stay apart there do so on a larger one. */
const PLOT = { width: 300, height: 200 };

const PICKED_SPOTS = {
  "below-left": [-127, 12, -10, 30],
  "above-right": [10, -30, 127, -12],
  above: [-30, -42, 87, -24],
  "below-right": [10, 12, 127, 30],
  "above-left": [-127, -30, -10, -12],
} as const satisfies Record<string, Box>;
const YOUR_SPOTS = {
  below: [-34, 9, 34, 26],
  above: [-34, -26, 34, -9],
} as const satisfies Record<string, Box>;

export type PickedSpot = keyof typeof PICKED_SPOTS;
export type YourSpot = keyof typeof YOUR_SPOTS;

/**
 * Where the labels of the picked build and of yours go: the first spot of each that stays on the
 * plot and covers neither the other dot nor the other label. The line falls to the right, so below
 * it to the left and above it to the right are the clear sides.
 */
export function labelSpots(picked: Place, yours: Place): [PickedSpot, YourSpot] {
  const at = ({ x, y }: Place, [l, t, r, b]: Box): Box => {
    const [px, py] = [(x / 100) * PLOT.width, (y / 100) * PLOT.height];
    return [px + l, py + t, px + r, py + b];
  };
  const apart = (a: Box, b: Box) => a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];
  const fits = ([l, t, r, b]: Box) =>
    l >= -10 && r <= PLOT.width + 10 && t >= -20 && b <= PLOT.height + 5;
  const first = <K extends string>(
    spots: Readonly<Record<K, Box>>,
    place: Place,
    clear: readonly Box[],
  ): K => {
    const names = Object.keys(spots) as K[];
    const free = names.filter((name) => fits(at(place, spots[name])));
    return (
      free.find((name) => clear.every((box) => apart(box, at(place, spots[name])))) ??
      free[0] ??
      names[0]!
    );
  };
  const spot = first(PICKED_SPOTS, picked, [at(yours, [-9, -9, 9, 9])]);
  const clear = [at(picked, [-11, -11, 11, 11]), at(picked, PICKED_SPOTS[spot])];
  return [spot, first(YOUR_SPOTS, yours, clear)];
}
