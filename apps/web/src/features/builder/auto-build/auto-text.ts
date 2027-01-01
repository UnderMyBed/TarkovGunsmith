import type { OptimizationResult } from "@tarkov/optimizer";
import { formatRub } from "../build-price.js";
import type { AutoOptions, SightChoice } from "./auto-options.js";
import type { AutoPoint } from "./curve.js";
import type { AutoBuildRun } from "./use-auto-build.js";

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
  return run.answers.filter(({ result }) => !result.ok && result.reason === "timeout").length;
}

/** The headline: where the run is, and how many builds it came to. */
export function headlineOf(run: AutoBuildRun, curve: readonly AutoPoint[]): string {
  if (run.error !== null) return "Auto build stopped";
  if (failureOf(run) !== null) return "No build fits these limits";
  if (!run.done) return "Working out the best builds";
  if (curve.length === 0) return "The search ran out of time";
  // A search that ran out of time could have found a better one.
  const settled = timeoutsOf(run) === 0;
  if (curve.length === 1) return settled ? "One build is best at both" : "One build found";
  return `${curve.length} ${settled ? "best builds" : "builds found"}, from least recoil to most ergonomics`;
}

/** What the chart's builds are, which is only the best there is when every search had its time. */
export function aboutOf(run: AutoBuildRun, curve: readonly AutoPoint[]): string {
  if (curve.length === 0) return run.done ? "" : "Each point is a complete build.";
  if (!run.done || timeoutsOf(run) > 0) {
    return `Each point is a complete build.${run.done && curve.length === 1 ? "" : " Pick any point."}`;
  }
  return curve.length === 1
    ? "No other build has less recoil or more ergonomics."
    : "Nothing beats a build on the line at both. Pick any point.";
}

const SIGHTS: Readonly<Record<Exclude<SightChoice, "none">, string>> = {
  any: "any sight",
  irons: "irons",
  reddot: "red dot",
  mid: "2–5× sight",
  far: "6× or stronger sight",
};

/** Everything asked for in one line, for a phone, where the options are folded away. */
export function summaryOf(
  { suppressor, light, foregrip, sight, magazine, leaveOut }: AutoOptions,
  budget: number | null,
  kept: number,
): string {
  const parts = (count: number, how: string) =>
    count === 0 ? [] : [`${count} ${count === 1 ? "part" : "parts"} ${how}`];
  const text = [
    ...(suppressor ? ["suppressor"] : []),
    ...(light ? ["light or laser"] : []),
    ...(foregrip ? ["foregrip"] : []),
    ...(sight === "none" ? [] : [SIGHTS[sight]]),
    ...(magazine === null ? [] : [magazine === 0 ? "any magazine" : `${magazine} rounds or more`]),
    ...(budget === null ? [] : [`up to ${formatRub(budget)}`]),
    ...parts(kept, "kept"),
    ...parts(leaveOut.length, "left out"),
  ].join(", ");
  return text === "" ? "Nothing in particular" : text.charAt(0).toUpperCase() + text.slice(1);
}
