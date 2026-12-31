import type { BlendObjective, OptimizationInput } from "@tarkov/optimizer";

/** The share of recoil in each run of the curve, from only ergonomics to only recoil. */
export const CURVE_WEIGHTS = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] as const;

export type AutoGoal = BlendObjective | "min-weight" | "max-accuracy";

/**
 * Every run an Auto build makes, in order: both ends of the curve first, so its range shows at
 * once, then the points between them, then the other goals.
 */
export const AUTO_GOALS: readonly AutoGoal[] = [
  0,
  1,
  ...CURVE_WEIGHTS.filter((w) => w !== 0 && w !== 1),
]
  .map((recoilWeight): AutoGoal => ({ type: "blend", recoilWeight }))
  .concat("min-weight", "max-accuracy");

/** What every run of one Auto build shares: the gun, its parts and the player's limits. */
export type AutoBuildInput = Omit<OptimizationInput, "objective" | "onProgress">;

/** The longest one run may take, in milliseconds. */
export const RUN_TIMEOUT_MS = 2000;
