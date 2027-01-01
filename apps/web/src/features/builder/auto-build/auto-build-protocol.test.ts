import { describe, expect, it, vi } from "vitest";
import type { LeastRecoilResult, OptimizationResult } from "@tarkov/optimizer";
import { answerAutoBuild, type AutoBuildReply } from "./auto-build-protocol.js";
import { CURVE_WEIGHTS, type AutoAnswer, type AutoBuildInput, type AutoGoal } from "./goals.js";

const inputWith = (budgetRub?: number) =>
  ({
    timeoutMs: 5,
    constraints: budgetRub === undefined ? {} : { budgetRub },
  }) as unknown as AutoBuildInput;
const ok = (ergonomics: number) =>
  ({ ok: true, stats: { ergonomics } }) as unknown as Extract<OptimizationResult, { ok: true }>;
const timeout = { ok: false, reason: "timeout" } as const;
const none = { ok: false, reason: "no-valid-combinations", message: "" } as const;

/** Each mix's build has 90 ergonomics with no say for recoil, and 15 at the other end. */
const mixed = (weight: number): OptimizationResult => ok(weight > 0.5 ? 15 : 90);

function answer({
  input = inputWith(),
  answered = [],
  mix = mixed,
  level = (at) => ok(at),
}: {
  input?: AutoBuildInput;
  answered?: readonly AutoAnswer[];
  mix?: (weight: number) => OptimizationResult;
  level?: (at: number) => LeastRecoilResult;
} = {}) {
  const replies: AutoBuildReply[] = [];
  const optimize = vi.fn((asked: { objective: unknown }) =>
    mix((asked.objective as { recoilWeight: number }).recoilWeight),
  );
  const leastRecoilAt = vi.fn(level);
  const leastRecoil = vi.fn(() => leastRecoilAt);
  answerAutoBuild({ input, answered }, (r) => replies.push(r), { optimize, leastRecoil });
  const answers = replies.flatMap((r) => (r.type === "answer" ? [r] : []));
  const goals = answers.map((r) => r.goal);
  return { replies, answers, goals, optimize, leastRecoil, leastRecoilAt };
}
const weights = (goals: readonly AutoGoal[]) =>
  goals.flatMap((g) => (g.type === "blend" ? [g.recoilWeight] : []));
const levels = (goals: readonly AutoGoal[]) =>
  goals.flatMap((g) => (g.type === "level" ? [g.minErgonomics] : []));
const allMixes = (goals: readonly AutoGoal[]) =>
  expect([...weights(goals)].sort((a, b) => a - b)).toEqual(CURVE_WEIGHTS);

describe("answerAutoBuild", () => {
  it("finds both ends, then the least recoil at 14 levels evenly between them", () => {
    const { goals, replies, optimize, leastRecoil, leastRecoilAt } = answer();
    expect(weights(goals)).toEqual([0.9995, 0.0005]);
    expect(goals.slice(2).every((g) => g.type === "level")).toBe(true);
    expect(levels(goals)).toEqual(Array.from({ length: 14 }, (_, i) => 20 + 5 * i));
    expect(replies.at(-1)).toEqual({ type: "done" });
    expect(optimize).toHaveBeenCalledWith({ ...inputWith(), objective: goals[0] });
    expect(leastRecoilAt).toHaveBeenCalledWith(20);
    // One for every level: the work they share is done once.
    expect(leastRecoil).toHaveBeenCalledTimes(1);
    expect(leastRecoil).toHaveBeenCalledWith(inputWith());
  });

  it("posts each answer before it looks for the next", () => {
    const seen: number[] = [];
    const replies: AutoBuildReply[] = [];
    const watch = <T>(result: T) => {
      seen.push(replies.length);
      return result;
    };
    answerAutoBuild({ input: inputWith(), answered: [] }, (r) => replies.push(r), {
      optimize: ({ objective }) =>
        watch(mixed((objective as { recoilWeight: number }).recoilWeight)),
      leastRecoil: () => (minErgonomics) => watch(ok(minErgonomics)),
    });
    expect(seen).toEqual(Array.from({ length: 16 }, (_, i) => i));
  });

  it("starts the levels from 0 when the steadiest build is below it", () => {
    const { goals } = answer({ mix: (w) => ok(w > 0.5 ? -40 : 75) });
    expect(levels(goals)[0]).toBe(5);
    expect(levels(goals).at(-1)).toBe(70);
  });

  it("asks for no level when the ends have the same ergonomics, as shown", () => {
    expect(answer({ mix: () => ok(50) }).goals).toHaveLength(2);
    expect(answer({ mix: (w) => ok(w > 0.5 ? -9 : -3) }).goals).toHaveLength(2);
  });

  it("tries every mix under a spend limit, and no level", () => {
    const { goals, leastRecoilAt } = answer({ input: inputWith(400_000) });
    allMixes(goals);
    expect(leastRecoilAt).not.toHaveBeenCalled();
  });

  it("tries the other mixes when an end ran out of time", () => {
    for (const end of [0.9995, 0.0005]) {
      const { goals, answers, leastRecoilAt } = answer({
        mix: (w) => (w === end ? timeout : mixed(w)),
      });
      allMixes(goals);
      expect(answers.filter((a) => !a.result.ok)).toHaveLength(1);
      expect(leastRecoilAt).not.toHaveBeenCalled();
    }
  });

  it("skips a level with no build, and says when one ran out of time", () => {
    const at = (reason: "none" | "over-budget" | "timeout") => (e: number) =>
      e === 20 ? ({ ok: false, reason } as const) : ok(e);
    for (const reason of ["none", "over-budget"] as const) {
      const { goals, replies } = answer({ level: at(reason) });
      expect(levels(goals)).toEqual(Array.from({ length: 13 }, (_, i) => 25 + 5 * i));
      expect(replies.at(-1)).toEqual({ type: "done" });
    }
    const { answers } = answer({ level: at("timeout") });
    expect(answers[2]?.result).toEqual(timeout);
    expect(answers).toHaveLength(16);
  });

  describe("when no level has a build, as for a gun only sold as a preset", () => {
    const level = () => ({ ok: false, reason: "none" }) as const;

    it("tries every mix instead", () => {
      const { goals, replies, leastRecoilAt } = answer({ level });
      expect(leastRecoilAt).toHaveBeenCalledTimes(14);
      allMixes(goals);
      expect(replies.at(-1)).toEqual({ type: "done" });
    });

    it("goes on from any point, repeating and losing nothing", () => {
      const whole = answer({ level }).answers.map(({ goal, result }) => ({ goal, result }));
      for (let had = 2; had <= whole.length; had++) {
        const { answers, leastRecoilAt } = answer({ level, answered: whole.slice(0, had) });
        expect(answers.map(({ goal, result }) => ({ goal, result }))).toEqual(whole.slice(had));
        // That the levels have no build is known once a mix has been tried in their place.
        expect(leastRecoilAt).toHaveBeenCalledTimes(had === 2 ? 14 : 0);
      }
    });

    it("tries the mixes too when the levels only ran out of time, and none when one has a build", () => {
      const late = answer({ level: (at) => (at === 20 ? timeout : level()) });
      expect(weights(late.goals)).toHaveLength(CURVE_WEIGHTS.length);
      expect(levels(late.goals)).toEqual([20]);
      expect(answer({ level: (at) => (at === 20 ? ok(at) : level()) }).goals).toHaveLength(3);
    });
  });

  it("stops at the first mix no build can answer: none can answer the rest", () => {
    const { replies, optimize } = answer({ mix: () => none });
    expect(optimize).toHaveBeenCalledTimes(1);
    expect(replies.map((r) => r.type)).toEqual(["answer", "done"]);
  });

  it("asks only for what has not been answered", () => {
    const whole = answer().answers.map(({ goal, result }) => ({ goal, result }));
    for (const had of [1, 2, 5]) {
      expect(answer({ answered: whole.slice(0, had) }).answers).toEqual(
        answer().answers.slice(had),
      );
    }
    const refused = [{ goal: whole[0]!.goal, result: none }];
    expect(answer({ answered: refused }).replies).toEqual([{ type: "done" }]);
  });

  it("reports what the solver throws", () => {
    expect(
      answer({
        mix: () => {
          throw new Error("cycle");
        },
      }).replies,
    ).toEqual([{ type: "error", message: "cycle" }]);
  });
});
