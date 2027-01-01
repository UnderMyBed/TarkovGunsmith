import { describe, expect, it } from "vitest";
import type { OptimizationResult } from "@tarkov/optimizer";
import { M4A1_24 } from "../../../test/m4a1-24.js";
import type { AutoOptions } from "./auto-options.js";
import { failureOf, headlineOf, summaryOf, timeoutsOf } from "./auto-text.js";
import { axisOf, labelSpots, positionOn } from "./axis.js";
import { balancedOf, curveOf, picksOf, strippedKinds } from "./curve.js";
import { ERGONOMICS_END, RECOIL_END, type AutoAnswer, type AutoGoal } from "./goals.js";
import { parseBudget } from "./use-auto-options.js";
import type { AutoBuildRun } from "./use-auto-build.js";

const found = (
  goal: AutoGoal,
  ergonomics: number,
  verticalRecoil: number,
  attachments: Record<string, string> = { a: `${ergonomics}/${verticalRecoil}` },
): AutoAnswer => ({
  goal,
  result: {
    ok: true,
    build: { attachments },
    stats: { ergonomics, verticalRecoil },
  } as unknown as OptimizationResult,
});
const mix = (recoilWeight: number): AutoGoal => ({ type: "blend", recoilWeight });
const level = (minErgonomics: number): AutoGoal => ({ type: "level", minErgonomics });
const late = (goal: AutoGoal): AutoAnswer => ({ goal, result: { ok: false, reason: "timeout" } });
const figures = (list: readonly { ergonomics: number; recoil: number }[]) =>
  list.map((p) => [p.ergonomics, p.recoil]);

/** 90/75 down to 20/54, asked out of order, with an end its neighbour beats and a repeat. */
const ANSWERS = [
  found(mix(ERGONOMICS_END), 90, 80),
  found(mix(RECOIL_END), 15, 54),
  found(mix(0.1), 90, 75),
  found(mix(0.2), 90, 75),
  found(level(70), 74, 66),
  found(mix(0.9), 20, 54),
  late(level(50)),
];
/** The same with no search out of time. */
const SETTLED = ANSWERS.slice(0, -1);
const CURVE = curveOf(ANSWERS);

describe("the curve", () => {
  it("holds each build once, highest ergonomics first, without the ones another beats", () => {
    expect(figures(CURVE)).toEqual([
      [90, 75],
      [74, 66],
      [20, 54],
    ]);
  });
  it("shows no ergonomics below the game's floor", () => {
    expect(figures(curveOf([found(mix(RECOIL_END), -4, 50)]))).toEqual([[0, 50]]);
  });
});

describe("balancedOf", () => {
  const curve = (...points: [number, number][]) =>
    curveOf(points.map(([e, r]) => found(level(e), e, r)));
  const balanced = (...points: [number, number][]) => balancedOf(curve(...points))?.ergonomics;
  it("is the build farthest from the line between the ends", () => {
    expect(balanced([90, 75], [74, 66], [20, 54])).toBe(74);
    expect(balanced([100, 100], [90, 60], [50, 45], [0, 40])).toBe(90);
  });
  it("weighs each figure against the curve's own range", () => {
    // 50 is farther from the line in plain points, 90 once recoil's short range counts as much.
    expect(balanced([100, 50], [90, 42], [50, 41], [0, 40])).toBe(90);
  });
  it("never takes a build on the worse side of the line over one on it", () => {
    expect(balanced([100, 100], [60, 95], [50, 50], [0, 0])).toBe(50);
  });
  it("needs a build between the ends", () => {
    expect(balancedOf([])).toBeNull();
    expect(balanced([90, 75], [20, 54])).toBeUndefined();
  });
});

describe("the picks", () => {
  it("run from the lowest recoil to the highest ergonomics", () => {
    const picks = picksOf(CURVE, ANSWERS);
    expect(picks.map((p) => [p.label, p.point.ergonomics])).toEqual([
      ["Lowest recoil", 20],
      ["Balanced", 74],
      ["Highest ergonomics", 90],
    ]);
    expect(picksOf([], ANSWERS)).toEqual([]);
  });
  it("give one build with two names one card", () => {
    expect(picksOf(CURVE.slice(0, 1), ANSWERS).map((p) => p.label)).toEqual([
      "Lowest recoil, highest ergonomics",
    ]);
  });
  it("name no end whose search ran out of time", () => {
    const short = ANSWERS.map((a) =>
      a.goal.type === "blend" && a.goal.recoilWeight === RECOIL_END ? late(a.goal) : a,
    );
    expect(picksOf(curveOf(short), short).map((p) => p.label)).toEqual([
      "Balanced",
      "Highest ergonomics",
    ]);
  });
});

describe("what the page says", () => {
  const run = (answers: readonly AutoAnswer[], over: Partial<AutoBuildRun> = {}): AutoBuildRun => ({
    answers,
    done: true,
    error: null,
    retry: () => {},
    ...over,
  });

  it("says where the run is, or why it has nothing", () => {
    expect(headlineOf(run(ANSWERS, { done: false }), CURVE)).toBe("Working out the best builds");
    expect(headlineOf(run(SETTLED), CURVE)).toBe(
      "3 best builds, from least recoil to most ergonomics",
    );
    expect(headlineOf(run(SETTLED), CURVE.slice(0, 1))).toBe("One build is best at both");
    expect(headlineOf(run(ANSWERS), CURVE.slice(0, 1))).toBe("One build found");
    expect(headlineOf(run(ANSWERS), CURVE)).toBe(
      "3 builds found, from least recoil to most ergonomics",
    );
    const whole = run([late(mix(ERGONOMICS_END)), late(level(20))]);
    expect(headlineOf(whole, [])).toBe("The search ran out of time");
    expect(timeoutsOf(whole)).toBe(2);
    expect(headlineOf(run([], { error: "boom" }), [])).toBe("Auto build stopped");
    const none = {
      goal: mix(ERGONOMICS_END),
      result: { ok: false, reason: "no-valid-combinations", message: "" },
    } as AutoAnswer;
    expect(headlineOf(run([none]), [])).toBe("No build fits these limits");
    expect(failureOf(run([late(mix(ERGONOMICS_END)), none]))).toBe(none.result);
  });
  it("sums up what is asked for in one line", () => {
    const options: AutoOptions = {
      suppressor: true,
      light: true,
      foregrip: true,
      sight: "irons",
      magazine: 30,
      budgetText: "",
      onlyBuyable: true,
      keep: [],
      leaveOut: [],
    };
    expect(summaryOf(options, null, 0)).toBe(
      "Suppressor, light or laser, foregrip, irons, 30 rounds or more",
    );
    const nothing = { suppressor: false, light: false, foregrip: false, sight: "none" } as const;
    expect(summaryOf({ ...options, ...nothing, magazine: null }, null, 0)).toBe(
      "Nothing in particular",
    );
    expect(
      summaryOf({ ...options, ...nothing, sight: "any", magazine: 0, leaveOut: ["a"] }, 400_000, 2),
    ).toBe("Any sight, any magazine, up to ₽400,000, 2 parts kept, 1 part left out");
  });
  it("reads a budget as people type it", () => {
    expect(parseBudget("₽400 000")).toBe(400_000);
    expect(parseBudget("400,000")).toBe(400_000);
    expect(parseBudget("400.000")).toBe(400_000);
    expect(parseBudget("400k")).toBe(400_000);
    expect(parseBudget("1.5K")).toBe(1500);
    for (const text of ["", "0", "lots", "-5", "1.5", "400000.50"])
      expect(parseBudget(text)).toBeNull();
  });
});

describe("axisOf", () => {
  it("runs between round numbers, with room at both ends", () => {
    const axis = axisOf([30, 81.3], 7);
    expect(axis.ticks).toEqual([20, 30, 40, 50, 60, 70, 80, 90]);
    expect([axis.min, axis.max]).toEqual([20, 90]);
    expect(axisOf([64.7, 91.4], 5).ticks).toEqual([60, 70, 80, 90, 100]);
  });
  it("still has a length when every build is the same", () => {
    const axis = axisOf([383, 383], 5);
    expect(positionOn(axis, 383)).toBe(50);
    expect(axis.ticks).toEqual([382, 383, 384]);
  });
  it("never goes below 0", () => {
    expect(axisOf([0, 40], 7).min).toBe(0);
  });
});

describe("labelSpots", () => {
  it("puts the picked build's label under the line, and yours below its dot", () => {
    expect(labelSpots({ x: 50, y: 50 }, { x: 80, y: 80 })).toEqual(["below-left", "below"]);
  });
  it("moves a label that would run off the left, or off the bottom", () => {
    expect(labelSpots({ x: 10, y: 20 }, { x: 80, y: 95 })).toEqual(["above-right", "above"]);
  });
  it("goes right above its dot when your build is below it and the right edge is near", () => {
    expect(labelSpots({ x: 68, y: 50 }, { x: 58, y: 58 })[0]).toBe("above");
  });
  it("keeps the labels off each other and off your dot", () => {
    expect(labelSpots({ x: 60, y: 50 }, { x: 40, y: 60 })[0]).toBe("above-right");
    expect(labelSpots({ x: 60, y: 50 }, { x: 50, y: 47 })).toEqual(["below-left", "above"]);
  });
});

describe("strippedKinds", () => {
  it("says which kinds of part the builds leave off, and which of yours to lock", () => {
    const bare = curveOf([
      found(mix(ERGONOMICS_END), 90, 80, { mod_reciever: "x", mod_magazine: "y" }),
    ]);
    const { names, paths } = strippedKinds(M4A1_24, bare);
    expect(names).toEqual(["sights", "lights"]);
    expect(paths).toHaveLength(9);
    expect(strippedKinds({ mod_reciever: "x" }, bare).names).toEqual([]);
    expect(strippedKinds(M4A1_24, [])).toEqual({ names: [], paths: [] });
  });
});
