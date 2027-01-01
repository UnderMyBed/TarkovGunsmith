import type {
  BlendObjective,
  LeastRecoilResult,
  OptimizationInput,
  OptimizationResult,
} from "@tarkov/optimizer";

/**
 * The shares of recoil in a run that only mixes ergonomics and recoil. The ends stop just short of
 * all or nothing: with no say at all for the other figure, the solver returns any of the builds
 * that tie on the first one, and "lowest recoil" can throw away 15 ergonomics for nothing.
 */
export const CURVE_WEIGHTS = [0.0005, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.9995] as const;
export const ERGONOMICS_END = CURVE_WEIGHTS[0];
export const RECOIL_END = CURVE_WEIGHTS[10];

/** How many builds to look for between the two ends. */
export const LEVELS = 14;

/** The least recoil among the builds with at least this much ergonomics. */
export interface LevelGoal {
  readonly type: "level";
  readonly minErgonomics: number;
}

export type AutoGoal = BlendObjective | LevelGoal;

/** What a goal came to. A level that no build reaches gives no answer at all. */
export type AutoResult = OptimizationResult | Extract<LeastRecoilResult, { ok: true }>;

export interface AutoAnswer {
  readonly goal: AutoGoal;
  readonly result: AutoResult;
}

/** What every run of one Auto build shares: the gun, its parts and the player's limits. */
export type AutoBuildInput = Omit<OptimizationInput, "objective" | "onProgress">;

/** The longest one run may take, in milliseconds. */
export const RUN_TIMEOUT_MS = 2000;
