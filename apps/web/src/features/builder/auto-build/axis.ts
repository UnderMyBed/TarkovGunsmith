/** One axis of the chart: the range it covers and where its labels go. */
export interface Axis {
  readonly min: number;
  readonly max: number;
  readonly ticks: readonly number[];
}

const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500];

/** An axis around `values` with room at both ends, so no point sits on the edge. */
export function axisOf(values: readonly number[]): Axis {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const room = Math.max((high - low) * 0.12, 1);
  const min = low - room;
  const max = high + room;
  const step = STEPS.find((s) => (max - min) / s <= 5) ?? 1000;
  const ticks: number[] = [];
  for (let t = Math.ceil(min / step) * step; t <= max; t += step) ticks.push(t);
  return { min, max, ticks };
}

/** Where `value` sits on the axis, in percent of its length. */
export function positionOn(axis: Axis, value: number): number {
  return ((value - axis.min) / (axis.max - axis.min)) * 100;
}
