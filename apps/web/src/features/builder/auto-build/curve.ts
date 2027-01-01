import {
  priceUnder,
  type AttachablePart,
  type BuildPrice,
  type PriceGate,
  type PricedPreset,
} from "@tarkov/data";
import type { WeaponSpec } from "@tarkov/ballistics";
import { areaOf, slotKind } from "../bench/areas.js";
import { coversOf } from "../build-price.js";
import { shownErgonomics } from "../ergonomics.js";
import { ERGONOMICS_END, RECOIL_END, type AutoAnswer } from "./goals.js";

/** One build Auto build found. */
export interface AutoPoint {
  /** The same for two goals that found the same build. */
  readonly key: string;
  readonly attachments: Readonly<Record<string, string>>;
  readonly spec: WeaponSpec;
  /** Ergonomics as the game shows it: never below 0. */
  readonly ergonomics: number;
  /** Vertical recoil. */
  readonly recoil: number;
}

/** Two builds whose stats differ by less than a shown digit are as good as each other. */
export const SHOWN = 0.05;

function pointOf(result: AutoAnswer["result"]): AutoPoint | null {
  if (!result.ok) return null;
  const attachments = { ...result.build.attachments };
  const key = Object.keys(attachments)
    .sort()
    .map((path) => `${path}=${attachments[path]}`)
    .join("|");
  return {
    key,
    attachments,
    spec: result.stats,
    ergonomics: shownErgonomics(result.stats.ergonomics),
    recoil: result.stats.verticalRecoil,
  };
}

/**
 * The curve: every build found, highest ergonomics first. Each stands once, and one that another
 * beats by the figures as shown is left out.
 */
export function curveOf(answers: readonly AutoAnswer[]): AutoPoint[] {
  const found = new Map<string, AutoPoint>();
  for (const { result } of answers) {
    const point = pointOf(result);
    if (point !== null) found.set(point.key, point);
  }
  const sorted = [...found.values()].sort(
    (a, b) => b.ergonomics - a.ergonomics || a.recoil - b.recoil,
  );
  const curve: AutoPoint[] = [];
  for (const point of sorted) {
    const last = curve.at(-1);
    if (last === undefined || point.recoil < last.recoil - SHOWN) curve.push(point);
  }
  return curve;
}

/**
 * The point that is better than `yours` at both ergonomics and recoil, by the figures as shown;
 * of several, the one whose smaller gain is largest, each gain measured against the curve's own
 * range. `null` when there is none.
 */
export function betterAtBoth(
  curve: readonly AutoPoint[],
  yours: Pick<AutoPoint, "ergonomics" | "recoil">,
): AutoPoint | null {
  const better = curve.filter(
    (p) => p.ergonomics - yours.ergonomics > SHOWN && yours.recoil - p.recoil > SHOWN,
  );
  const spread = (of: (p: AutoPoint) => number) => {
    const all = curve.map(of);
    return Math.max(...all) - Math.min(...all) || 1;
  };
  const ergo = spread((p) => p.ergonomics);
  const recoil = spread((p) => p.recoil);
  const gain = (p: AutoPoint) =>
    Math.min((p.ergonomics - yours.ergonomics) / ergo, (yours.recoil - p.recoil) / recoil);
  return better.reduce<AutoPoint | null>(
    (best, p) => (best === null || gain(p) > gain(best) ? p : best),
    null,
  );
}

/**
 * The build that gives up least of both figures: the one farthest, on the better side, from the
 * straight line between the curve's ends, each figure measured against the curve's own range.
 * `null` when there is nothing between the ends.
 */
export function balancedOf(curve: readonly AutoPoint[]): AutoPoint | null {
  const most = curve[0];
  const least = curve.at(-1);
  if (most === undefined || least === undefined) return null;
  // The ends are 0 and 1 on both figures, so this rises with the distance from their line.
  const off = (p: AutoPoint) =>
    (p.ergonomics - least.ergonomics) / (most.ergonomics - least.ergonomics) -
    (p.recoil - least.recoil) / (most.recoil - least.recoil);
  return curve
    .slice(1, -1)
    .reduce<AutoPoint | null>((best, p) => (best === null || off(p) > off(best) ? p : best), null);
}

export interface AutoPick {
  /** "Balanced", or two names when one build is both. */
  readonly label: string;
  readonly point: AutoPoint;
}

/**
 * Up to three builds worth offering by name. A build that earns two names is offered once. An end
 * whose search ran out of time has no name to give: something past the curve could still beat it.
 */
export function picksOf(curve: readonly AutoPoint[], answers: readonly AutoAnswer[]): AutoPick[] {
  const settled = (end: number) =>
    answers.some(
      ({ goal, result }) => goal.type === "blend" && goal.recoilWeight === end && result.ok,
    );
  const named: [string, AutoPoint | null | undefined][] = [
    ["Lowest recoil", settled(RECOIL_END) ? curve.at(-1) : null],
    ["Balanced", balancedOf(curve)],
    ["Highest ergonomics", settled(ERGONOMICS_END) ? curve[0] : null],
  ];
  const picks: AutoPick[] = [];
  for (const [label, point] of named) {
    if (!point) continue;
    const at = picks.findIndex((p) => p.point.key === point.key);
    if (at < 0) picks.push({ label, point });
    else picks[at] = { point, label: `${picks[at]!.label}, ${label.toLowerCase()}` };
  }
  return picks;
}

export interface PartChange {
  readonly path: string;
  readonly from: string | undefined;
  readonly to: string | undefined;
}

/** Every slot whose part differs, in the order of the new build and then what came off. */
export function changesBetween(
  from: Readonly<Record<string, string>>,
  to: Readonly<Record<string, string>>,
): PartChange[] {
  return [...new Set([...Object.keys(to), ...Object.keys(from)])]
    .filter((path) => from[path] !== to[path])
    .map((path) => ({ path, from: from[path], to: to[path] }));
}

/**
 * The dearest part a build adds that has to be bought by itself, or `null` when every new part
 * comes with the gun or has no known price.
 */
export function dearestNewPart(
  changes: readonly PartChange[],
  from: Readonly<Record<string, string>>,
  price: BuildPrice,
  gate: PriceGate,
  presets: readonly PricedPreset[],
  parts: ReadonlyMap<string, AttachablePart>,
): { readonly itemId: string; readonly priceRUB: number } | null {
  const had = new Set(Object.values(from));
  const withGun = coversOf(price, presets);
  let dearest: { itemId: string; priceRUB: number } | null = null;
  for (const { to } of changes) {
    if (to === undefined || had.has(to) || withGun.has(to)) continue;
    const priceRUB = priceUnder(gate, parts.get(to)!);
    if (priceRUB === null || (dearest !== null && priceRUB <= dearest.priceRUB)) continue;
    dearest = { itemId: to, priceRUB };
  }
  return dearest;
}

/** Kinds of part whose worth the stats don't show. */
const KEPT_KINDS = [
  { name: "magazine", is: (path: string) => slotKind(path).startsWith("mod_magazine") },
  { name: "sights", is: (path: string) => areaOf(path) === "Sights" },
  { name: "lights", is: (path: string) => areaOf(path) === "Lights" },
  { name: "loaded rounds", is: (path: string) => slotKind(path).startsWith("camora") },
] as const;

/**
 * What some of `points` take off your build and put nothing in place of, of the kinds that help
 * neither figure, so the solver drops them however much the player needs them. `paths` are your parts of
 * those kinds, which locking keeps.
 */
export function strippedKinds(
  yours: Readonly<Record<string, string>>,
  points: readonly AutoPoint[],
): { readonly names: readonly string[]; readonly paths: readonly string[] } {
  const stripped = KEPT_KINDS.map(({ name, is }) => ({
    name,
    paths: Object.keys(yours).filter(is),
    dropped: points.some((p) => !Object.keys(p.attachments).some(is)),
  })).filter((kind) => kind.paths.length > 0 && kind.dropped);
  return { names: stripped.map((k) => k.name), paths: stripped.flatMap((k) => k.paths) };
}
