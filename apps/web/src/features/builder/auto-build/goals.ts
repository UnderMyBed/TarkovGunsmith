import type { BlendObjective, OptimizationInput } from "@tarkov/optimizer";

/**
 * The share of recoil in each run of the curve. The ends stop just short of all or nothing: with no
 * say at all for the other figure, the solver returns any of the builds that tie on the first one,
 * and "lowest recoil" can throw away 15 ergonomics for nothing.
 */
export const CURVE_WEIGHTS = [0.0005, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.9995] as const;
export const ERGONOMICS_END = CURVE_WEIGHTS[0];
export const RECOIL_END = CURVE_WEIGHTS[10];

export type AutoGoal = BlendObjective | "min-weight" | "max-accuracy";

/**
 * Every run an Auto build makes, in order: both ends of the curve first, so its range shows at
 * once, then the points between them, then the other goals.
 */
export const AUTO_GOALS: readonly AutoGoal[] = [
  ERGONOMICS_END,
  RECOIL_END,
  ...CURVE_WEIGHTS.filter((w) => w !== ERGONOMICS_END && w !== RECOIL_END),
]
  .map((recoilWeight): AutoGoal => ({ type: "blend", recoilWeight }))
  .concat("min-weight", "max-accuracy");

/** What every run of one Auto build shares: the gun, its parts and the player's limits. */
export type AutoBuildInput = Omit<OptimizationInput, "objective" | "onProgress">;

/** The longest one run may take, in milliseconds. */
export const RUN_TIMEOUT_MS = 2000;
