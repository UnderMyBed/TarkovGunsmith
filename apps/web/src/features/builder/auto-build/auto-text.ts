import type { OptimizationResult } from "@tarkov/optimizer";
import { oneDecimal } from "../figures.js";
import { CURVE_WEIGHTS } from "./goals.js";
import { betterAtBoth, SHOWN, type AutoPoint } from "./curve.js";
import type { AutoBuildRun } from "./use-auto-build.js";

type Figures = Pick<AutoPoint, "ergonomics" | "recoil">;
export type AutoFailure = Exclude<
  Extract<OptimizationResult, { ok: false }>,
  { reason: "timeout" }
>;

/** Why no build answers any goal, when that is settled: the same whichever goal asked. */
export function failureOf(run: AutoBuildRun): AutoFailure | null {
  for (const { result } of run.answers) {
    if (!result.ok && result.reason !== "timeout") return result;
  }
  return null;
}

/** How many of the curve's runs ran out of time. */
export function timeoutsOf(run: AutoBuildRun): number {
  return run.answers.filter(
    ({ goal, result }) => typeof goal !== "string" && !result.ok && result.reason === "timeout",
  ).length;
}

/** Whether every point the curve will have is in. */
export function curveDone(run: AutoBuildRun): boolean {
  return (
    run.done || run.answers.filter((a) => typeof a.goal !== "string").length >= CURVE_WEIGHTS.length
  );
}

/** The panel's first line: what Auto build has to offer over `yours`, and whether yours `works`. */
export function headlineOf(
  run: AutoBuildRun,
  curve: readonly AutoPoint[],
  yours: Figures,
  works = true,
): string {
  if (run.error !== null) return "Auto build stopped";
  if (failureOf(run) !== null) return "No build fits these limits";
  if (!curveDone(run)) return "Working out the best builds";
  if (curve.length === 0) return "The search ran out of time";
  if (!works) return "Your build won't work yet. These do";
  const both = betterAtBoth(curve, yours);
  if (both !== null) {
    const ergonomics = oneDecimal(both.ergonomics - yours.ergonomics);
    const recoil = oneDecimal(yours.recoil - both.recoil);
    return `You can have ${ergonomics} more ergonomics and ${recoil} less recoil`;
  }
  const near = (a: number, b: number) => Math.abs(a - b) <= SHOWN;
  if (curve.some((p) => near(p.ergonomics, yours.ergonomics) && near(p.recoil, yours.recoil))) {
    return "Your build is already one of the best";
  }
  // At least as good at one and better at the other.
  const gentler = curve.find(
    (p) => near(p.recoil, yours.recoil) && p.ergonomics > yours.ergonomics,
  );
  if (gentler !== undefined) {
    const more = oneDecimal(gentler.ergonomics - yours.ergonomics);
    return `You can have ${more} more ergonomics at the same recoil`;
  }
  const steadier = curve.find(
    (p) => near(p.ergonomics, yours.ergonomics) && p.recoil < yours.recoil,
  );
  if (steadier !== undefined) {
    const less = oneDecimal(yours.recoil - steadier.recoil);
    return `You can have ${less} less recoil at the same ergonomics`;
  }
  return "None of these beats your build at both";
}

/** What it may change, from how many of the build's parts are locked. */
export function scopeLine(locked: number, fitted: number): string {
  const free = fitted - locked;
  if (locked === 0)
    return "Nothing is locked, so it may change any part. To keep one, pick it and press Lock.";
  const keeps =
    free === 0
      ? `It keeps ${locked === 1 ? "your one part" : `all ${locked} parts`}, and can only fill open slots.`
      : `It keeps your ${locked} locked ${locked === 1 ? "part" : "parts"} and works on the other ${free}.`;
  return `${keeps} Unlock ${free === 0 ? "some" : "more"} to widen the range.`;
}
