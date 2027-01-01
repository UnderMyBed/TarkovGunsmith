import { beforeAll, describe, expect, it } from "vitest";
import type { OptimizationResult } from "@tarkov/optimizer";
import { capturedBench } from "../../../test/bench.js";
import { M4A1, M4A1_24 } from "../../../test/m4a1-24.js";
import { axisOf, positionOn } from "./axis.js";
import { failureOf, headlineOf, scopeLine, timeoutsOf } from "./auto-text.js";
import {
  balancedOf,
  betterAtBoth,
  changesBetween,
  curveOf,
  dearestNewPart,
  picksOf,
  strippedKinds,
} from "./curve.js";
import { ERGONOMICS_END, RECOIL_END, type AutoAnswer, type AutoGoal } from "./goals.js";
import { changeText, priceDifference } from "./pick-card.js";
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
  it("of several better at both, take the one that gives most of each", () => {
    expect(betterAtBoth(CURVE, { ergonomics: 10, recoil: 90 })?.ergonomics).toBe(74);
  });
  it("don't call a build better for a difference too small to show", () => {
    expect(betterAtBoth(CURVE, { ergonomics: 73.96, recoil: 70 })).toBeNull();
  });
});

describe("what the panel says", () => {
  const run = (answers: readonly AutoAnswer[], over: Partial<AutoBuildRun> = {}): AutoBuildRun => ({
    answers,
    done: true,
    error: null,
    retry: () => {},
    ...over,
  });
  const says = (ergonomics: number, recoil: number) =>
    headlineOf(run(ANSWERS), CURVE, { ergonomics, recoil });

  it("leads with what you could gain", () => {
    expect(says(70, 69)).toBe("You can have 4 more ergonomics and 3 less recoil");
    expect(says(74, 66)).toBe("Your build is already one of the best");
    expect(says(70, 66)).toBe("You can have 4 more ergonomics at the same recoil");
    expect(says(74, 68.5)).toBe("You can have 2.5 less recoil at the same ergonomics");
    expect(says(80, 60)).toBe("None of these beats your build at both");
    expect(headlineOf(run(ANSWERS), CURVE, { ergonomics: 74, recoil: 66 }, false)).toBe(
      "Your build won't work yet. These do",
    );
  });
  it("says where the run is, or why it has nothing", () => {
    const yours = { ergonomics: 1, recoil: 1 };
    const half = run(ANSWERS, { done: false });
    expect(headlineOf(half, CURVE, yours)).toBe("Working out the best builds");
    const whole = run([late(mix(ERGONOMICS_END)), late(level(20))]);
    expect(headlineOf(whole, [], yours)).toBe("The search ran out of time");
    expect(timeoutsOf(whole)).toBe(2);
    expect(headlineOf(run([], { error: "boom" }), [], yours)).toBe("Auto build stopped");
    const none = {
      goal: mix(ERGONOMICS_END),
      result: { ok: false, reason: "no-valid-combinations", message: "" },
    } as AutoAnswer;
    expect(headlineOf(run([none]), [], yours)).toBe("No build fits these limits");
    expect(failureOf(run([late(mix(ERGONOMICS_END)), none]))).toBe(none.result);
  });
  it("counts the parts it may change", () => {
    expect(scopeLine(0, 9)).toBe(
      "Nothing is locked, so it may change any part. To keep one, pick it and press Lock.",
    );
    expect(scopeLine(17, 24)).toBe(
      "It keeps your 17 locked parts and works on the other 7. Unlock more to widen the range.",
    );
    expect(scopeLine(3, 3)).toBe(
      "It keeps all 3 parts, and can only fill open slots. Unlock some to widen the range.",
    );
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
  it("words a change and a price difference", () => {
    const name = (id: string) => id.toUpperCase();
    expect(changesBetween({ a: "x", b: "y", c: "z" }, { a: "x", b: "w", d: "v" })).toEqual([
      { path: "b", from: "y", to: "w" },
      { path: "d", from: undefined, to: "v" },
      { path: "c", from: "z", to: undefined },
    ]);
    expect(changeText({ path: "b", from: "y", to: "w" }, name)).toBe("Y to W");
    expect(changeText({ path: "d", from: undefined, to: "v" }, name)).toBe("Adds V");
    expect(changeText({ path: "c", from: "z", to: undefined }, name)).toBe("Takes off Z");
    expect(priceDifference(1500, 1000)).toBe("+₽500");
    expect(priceDifference(1000, 1500)).toBe("−₽500");
    expect(priceDifference(1000, 1000)).toBe("Same price");
    expect(priceDifference(1000, null)).toBe("₽1,000");
    expect(priceDifference(null, 1000)).toBe("Price not known");
  });
});

describe("axisOf", () => {
  it("leaves room at both ends and labels round numbers", () => {
    const axis = axisOf([20, 90]);
    expect(axis.ticks).toEqual([20, 40, 60, 80]);
    expect(positionOn(axis, 20)).toBeGreaterThan(5);
    expect(positionOn(axis, 90)).toBeLessThan(95);
  });
  it("still has a length when every build is the same", () => {
    const axis = axisOf([383, 383]);
    expect(positionOn(axis, 383)).toBe(50);
    expect(axis.ticks).toEqual([382, 383, 384]);
  });
});

describe("on the 24-part M4A1", () => {
  let captured: Awaited<ReturnType<typeof capturedBench>>;
  beforeAll(async () => {
    captured = await capturedBench(M4A1);
  });

  it("names the dearest part that has to be bought, past ones the build had", () => {
    const { bench, presets } = captured;
    const price = { status: "priced", totalRUB: 1, presetId: null } as const;
    const dearest = (from: Record<string, string>) =>
      dearestNewPart(changesBetween(from, M4A1_24), from, price, null, presets, bench.parts);
    const all = dearest({})!;
    const itsPath = Object.keys(M4A1_24).find((p) => M4A1_24[p] === all.itemId)!;
    // Had already, somewhere else on the gun: not new.
    const next = dearest({ elsewhere: M4A1_24[itsPath]! })!;
    expect(next.priceRUB).toBeLessThan(all.priceRUB);
    expect(dearest({ ...M4A1_24 })).toBeNull();
  });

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
