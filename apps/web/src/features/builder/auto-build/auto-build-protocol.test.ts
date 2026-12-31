import { describe, expect, it, vi } from "vitest";
import type { OptimizationResult } from "@tarkov/optimizer";
import { answerAutoBuild, type AutoBuildReply } from "./auto-build-protocol.js";
import { AUTO_GOALS, CURVE_WEIGHTS, type AutoBuildInput } from "./goals.js";

const input = { timeoutMs: 5 } as unknown as AutoBuildInput;
const ok = { ok: true } as unknown as OptimizationResult;
const timeout: OptimizationResult = { ok: false, reason: "timeout" };

function answer(solve: (at: number) => OptimizationResult) {
  const replies: AutoBuildReply[] = [];
  let at = 0;
  const run = vi.fn(() => solve(at++));
  answerAutoBuild({ input, goals: AUTO_GOALS }, (r) => replies.push(r), run);
  return { replies, run };
}

describe("AUTO_GOALS", () => {
  it("asks for both ends of the curve, then what lies between, then the other goals", () => {
    const weights = AUTO_GOALS.flatMap((g) => (typeof g === "string" ? [] : [g.recoilWeight]));
    expect(weights.slice(0, 3)).toEqual([0.0005, 0.9995, 0.1]);
    expect([...weights].sort((a, b) => a - b)).toEqual(CURVE_WEIGHTS);
    expect(AUTO_GOALS.slice(-2)).toEqual(["min-weight", "max-accuracy"]);
  });
});

describe("answerAutoBuild", () => {
  it("answers every goal with the same input, and carries on past one out of time", () => {
    const { replies, run } = answer((at) => (at === 1 ? timeout : ok));
    expect(replies).toHaveLength(AUTO_GOALS.length + 1);
    expect(replies[1]).toEqual({ type: "answer", goal: AUTO_GOALS[1], result: timeout });
    expect(replies.at(-1)).toEqual({ type: "done" });
    expect(run).toHaveBeenNthCalledWith(1, { ...input, objective: AUTO_GOALS[0] });
  });

  it("stops at the first goal no build can answer: none can answer the rest", () => {
    const none = {
      ok: false,
      reason: "no-valid-combinations",
      message: "",
    } as OptimizationResult;
    const { replies, run } = answer(() => none);
    expect(run).toHaveBeenCalledTimes(1);
    expect(replies.map((r) => r.type)).toEqual(["answer", "done"]);
  });

  it("reports what the solver throws", () => {
    expect(
      answer(() => {
        throw new Error("cycle");
      }).replies,
    ).toEqual([{ type: "error", message: "cycle" }]);
  });
});
