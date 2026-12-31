import { optimize, type OptimizationResult } from "@tarkov/optimizer";
import type { AutoBuildInput, AutoGoal } from "./goals.js";

export interface AutoBuildRequest {
  readonly input: AutoBuildInput;
  readonly goals: readonly AutoGoal[];
}

/** What the worker posts back: an answer per goal as each is found, then `done`, or an error. */
export type AutoBuildReply =
  | { readonly type: "answer"; readonly goal: AutoGoal; readonly result: OptimizationResult }
  | { readonly type: "done" }
  | { readonly type: "error"; readonly message: string };

/**
 * Solve each goal in turn. The first one that no build can answer settles the rest, except for a
 * run out of time: which builds exist does not depend on the goal, so it is the only answer.
 */
export function answerAutoBuild(
  { input, goals }: AutoBuildRequest,
  post: (reply: AutoBuildReply) => void,
  solve: typeof optimize = optimize,
): void {
  try {
    for (const goal of goals) {
      const result = solve({ ...input, objective: goal });
      post({ type: "answer", goal, result });
      if (!result.ok && result.reason !== "timeout") break;
    }
    post({ type: "done" });
  } catch (error) {
    // A slot graph with a cycle or a broken record: `optimize` throws.
    post({ type: "error", message: error instanceof Error ? error.message : String(error) });
  }
}

/** The reply to a request the worker could not read. */
export const UNREADABLE_REQUEST: AutoBuildReply = {
  type: "error",
  message: "The build could not be read.",
};
