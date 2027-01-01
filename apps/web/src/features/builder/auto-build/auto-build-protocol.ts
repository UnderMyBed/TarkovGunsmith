import { leastRecoil, optimize, type OptimizationResult } from "@tarkov/optimizer";
import { shownErgonomics } from "../ergonomics.js";
import {
  CURVE_WEIGHTS,
  ERGONOMICS_END,
  LEVELS,
  RECOIL_END,
  type AutoAnswer,
  type AutoBuildInput,
  type AutoGoal,
  type AutoResult,
} from "./goals.js";

export interface AutoBuildRequest {
  readonly input: AutoBuildInput;
  /** What this input has been answered already, which is not worked out again. */
  readonly answered: readonly AutoAnswer[];
}

/** What the worker posts back: each answer as it is found, then `done`, or an error. */
export type AutoBuildReply =
  | ({ readonly type: "answer" } & AutoAnswer)
  | { readonly type: "done" }
  | { readonly type: "error"; readonly message: string };

const blend = (recoilWeight: number): AutoGoal => ({ type: "blend", recoilWeight });
const ENDS = [blend(RECOIL_END), blend(ERGONOMICS_END)];
const MIDDLE = CURVE_WEIGHTS.filter((w) => w !== ERGONOMICS_END && w !== RECOIL_END).map(blend);

/** No build meets what was asked for, whichever goal asks: a run out of time says nothing of that. */
const refused = (result: AutoResult) => !result.ok && result.reason !== "timeout";

/** The goals between the two ends: levels of ergonomics, or mixes where levels can't be asked for. */
function between(input: AutoBuildInput, ends: readonly AutoResult[]): readonly AutoGoal[] {
  const [low, high] = ends.map((end) => (end.ok ? shownErgonomics(end.stats.ergonomics) : null));
  // Over the limit, a level can't say whether a cheaper build fits.
  if (input.constraints.budgetRub !== undefined || low == null || high == null) return MIDDLE;
  if (high <= low) return [];
  return Array.from({ length: LEVELS }, (_, i) => ({
    type: "level",
    minErgonomics: low + ((high - low) * (i + 1)) / (LEVELS + 1),
  }));
}

/**
 * Find both ends of the curve, then the builds between them, posting each as it is found. Every
 * level has a build, the one at the ergonomics end at least, but a slow machine can run out of time
 * on all of them: the mixes, which take less work, are tried then.
 */
export function answerAutoBuild(
  { input, answered }: AutoBuildRequest,
  post: (reply: AutoBuildReply) => void,
  solvers: {
    readonly optimize: (input: Parameters<typeof optimize>[0]) => OptimizationResult;
    readonly leastRecoil: typeof leastRecoil;
  } = { optimize, leastRecoil },
): void {
  const before = new Map(answered.map((a) => [JSON.stringify(a.goal), a.result]));
  const had = (goal: AutoGoal) => before.has(JSON.stringify(goal));
  // One for the whole run: the work the levels share is done once.
  let leastRecoilAt: ReturnType<typeof leastRecoil> | undefined;
  const solve = (goal: AutoGoal): AutoResult | null => {
    if (goal.type === "blend") return solvers.optimize({ ...input, objective: goal });
    leastRecoilAt ??= solvers.leastRecoil(input);
    const found = leastRecoilAt(goal.minErgonomics);
    if (found.ok) return found;
    return found.reason === "timeout" ? { ok: false, reason: "timeout" } : null;
  };
  /** Answers each goal in turn, up to the first that is refused. */
  const answer = (goals: readonly AutoGoal[]): AutoResult[] => {
    const results: AutoResult[] = [];
    for (const goal of goals) {
      const result = before.get(JSON.stringify(goal)) ?? solve(goal);
      if (result === null) continue;
      if (!had(goal)) post({ type: "answer", goal, result });
      results.push(result);
      if (refused(result)) break;
    }
    return results;
  };
  try {
    const ends = answer(ENDS);
    if (!ends.some(refused)) {
      // An answered mix says the levels were tried and ran out of time.
      const goals = MIDDLE.some(had) ? MIDDLE : between(input, ends);
      const builds = answer(goals).some((result) => result.ok);
      if (goals.length > 0 && goals !== MIDDLE && !builds) answer(MIDDLE);
    }
    post({ type: "done" });
  } catch (error) {
    // A slot graph with a cycle or a broken record: the solver throws.
    post({ type: "error", message: error instanceof Error ? error.message : String(error) });
  }
}

/** The reply to a request the worker could not read. */
export const UNREADABLE_REQUEST: AutoBuildReply = {
  type: "error",
  message: "The build could not be read.",
};
