import type {
  AttachablePart,
  AvailabilityInput,
  BuildV6,
  PresetContents,
  PriceGate,
  WeaponTree,
} from "@tarkov/data";
import type { BallisticWeapon, WeaponSpec } from "@tarkov/ballistics";

/** What the solver optimizes first. Ties go to the cheaper build, then to the one with fewer parts. */
export type Objective = "min-recoil" | "max-ergonomics" | "min-weight" | "max-accuracy";

/**
 * Ergonomics and recoil together: the build with the highest
 * `(1 − recoilWeight) · ergonomics − recoilWeight · 100 · recoilModifier`, both summed over its
 * parts. No build is better on both than the one it returns, unless the weight is 0 or 1, where
 * the figure it leaves out is not looked at.
 */
export interface BlendObjective {
  readonly type: "blend";
  /** From 0 (only ergonomics) to 1 (only recoil). */
  readonly recoilWeight: number;
}

export interface OptimizationConstraints {
  /**
   * Hard cap in RUB on the whole build — the weapon (or the preset it is bought as) plus its
   * parts, priced by `@tarkov/data`'s `buildPriceUnder` rule. `undefined` → no budget.
   */
  readonly budgetRub?: number;
  /**
   * Whose gates decide what can be bought and at what price (`@tarkov/data` `priceUnder`);
   * `null` is theorycraft.
   */
  readonly profile: PriceGate;
  /**
   * Slot path → item id (put this part there) or `null` (leave it empty), wherever the build
   * has that path. A pinned part skips the availability gate. Slots absent from the map are
   * the solver's to choose. The result's {@link PinReport} says which pins it kept.
   */
  readonly pinnedSlots: ReadonlyMap<string, string | null>;
  /**
   * Slot path → the part that stays there, in every build returned. What it sits on may change,
   * but only to a part that still holds it. A locked part skips the availability gate; one with
   * no price the profile can pay counts as nothing toward the price and the budget, and the
   * result names it in `unpricedLocks`. A pin a lock contradicts is ignored.
   */
  readonly lockedSlots?: ReadonlyMap<string, string>;
  /** The build has at least one part from each of these. At most 31. */
  readonly needs?: readonly ReadonlySet<string>[];
  /** Parts on no build, unless locked at that slot. A pin of one is ignored. */
  readonly excluded?: ReadonlySet<string>;
}

export interface OptimizationInput {
  /** Adapted weapon (output of `apps/web`'s `adaptWeapon`). */
  readonly weapon: BallisticWeapon;
  /** The weapon's own record, for its offers and its short name in messages. */
  readonly weaponItem: AvailabilityInput & { readonly shortName: string };
  /** The weapon's presets, so parts a bought preset comes with are not paid for twice. */
  readonly presets?: readonly PresetContents[];
  /** Resolved weapon slot tree (output of `useWeaponTree`). */
  readonly slotTree: WeaponTree;
  /** Every attachable part (output of `usePartCatalog`): mods, barrels, scopes, magazines, ammo. */
  readonly parts: readonly AttachablePart[];
  readonly constraints: OptimizationConstraints;
  readonly objective: Objective | BlendObjective;
  /** Wall-clock safety net in milliseconds. Default 2000. */
  readonly timeoutMs?: number;
  /**
   * Called each time the search takes a candidate build to check against the conflict rules,
   * with how many it has taken so far in this run, across every search the run makes. It only
   * observes: the result is the same with or without it.
   */
  readonly onProgress?: (progress: OptimizationProgress) => void;
}

/** How far a run has got. */
export interface OptimizationProgress {
  /** Candidate builds checked so far. */
  readonly nodes: number;
}

/** Why a pin is not in the result. */
export type DroppedPinReason =
  /** The build the solver chose has no slot at that path. */
  | "absent"
  /** The slot at that path does not take the pinned part. */
  | "not-allowed"
  /** The game data does not hold the pinned id. */
  | "unknown-item"
  /** The pin asks to leave a required slot empty. */
  | "required";

export interface DroppedPin {
  readonly path: string;
  readonly itemId: string | null;
  readonly reason: DroppedPinReason;
}

export interface PinReport {
  /** Paths whose pin the build keeps. */
  readonly honoured: readonly string[];
  readonly dropped: readonly DroppedPin[];
}

export type OptimizationResult =
  | {
      readonly ok: true;
      readonly build: BuildV6;
      readonly stats: WeaponSpec;
      readonly pins: PinReport;
      /** Locked parts the price leaves out: no price for them is known under the profile. */
      readonly unpricedLocks: readonly string[];
    }
  | {
      /** The safety net fired before the search finished. */
      readonly ok: false;
      readonly reason: "timeout";
    }
  | {
      /** The profile cannot get the weapon at all. */
      readonly ok: false;
      readonly reason: "weapon-unavailable";
      readonly message: string;
    }
  | {
      /** A required slot nothing the profile can get fills, however the weapon is bought. */
      readonly ok: false;
      readonly reason: "required-slot";
      readonly slotPath: string;
      readonly message: string;
    }
  | {
      /**
       * Complete builds that meet the needs, with no part left out, exist, but none that keeps
       * every pin.
       */
      readonly ok: false;
      readonly reason: "pin-conflict";
      readonly paths: readonly string[];
      readonly message: string;
    }
  | {
      /**
       * Complete builds that meet the needs, with no part left out, exist, but none keeps every
       * locked part (or, under a budget, none that does has a known price). With `alone`,
       * unlocking any one of `paths` is enough; otherwise `paths` are to be unlocked together.
       */
      readonly ok: false;
      readonly reason: "lock-conflict";
      readonly paths: readonly string[];
      readonly alone: boolean;
      readonly message: string;
    }
  | {
      /**
       * Complete builds with no part left out exist, but none has a part from each of the needs
       * (or, under a budget, none that does has a known price). `needs` are indexes
       * into the constraint's. With `alone`, dropping any one of them is enough; otherwise they
       * are to be dropped together. With `locksToo`, the locks stop every such build as well, so
       * after that some of them have to be undone too.
       */
      readonly ok: false;
      readonly reason: "needs-conflict";
      readonly needs: readonly number[];
      readonly alone: boolean;
      readonly locksToo: boolean;
      readonly message: string;
    }
  | {
      /**
       * Complete builds exist (or, under a budget, ones of known price), but each has a part
       * from `excluded`.
       */
      readonly ok: false;
      readonly reason: "excluded-conflict";
      readonly message: string;
    }
  | {
      /**
       * No complete build fits the budget: the gun alone costs more, or the cheapest build that
       * keeps the pins and locks, meets the needs and has no part left out does. `cheapest` is
       * that price in roubles, the one `message` names, and `of` says which of the two it is for.
       */
      readonly ok: false;
      readonly reason: "infeasible-budget";
      readonly cause: "over-budget";
      readonly cheapest: number;
      readonly of: "gun" | "build";
      readonly message: string;
    }
  | {
      /**
       * No complete build that keeps the pins, meets the needs and has no part left out has a
       * known price, so none can be shown to fit the budget. Lifting the pins at `paths` gives
       * one that does — or, when the run ran out of time finding out, `paths` are pins every
       * build that keeps them leaves unpriced.
       */
      readonly ok: false;
      readonly reason: "infeasible-budget";
      readonly cause: "pins";
      readonly paths: readonly string[];
      readonly message: string;
    }
  | {
      /**
       * No complete build has a known price on this profile, pinned or not (or the gun has
       * none), so none can be shown to fit a budget. A bigger budget does not help.
       */
      readonly ok: false;
      readonly reason: "infeasible-budget";
      readonly cause: "unpriced";
      readonly message: string;
    }
  | {
      /**
       * Under a budget, pinned parts whose price under the profile is not known: unpinning
       * these (and only these) gives a build of known price.
       */
      readonly ok: false;
      readonly reason: "pinned-unpriced";
      readonly itemIds: readonly string[];
      readonly message: string;
    }
  | {
      /** Every complete build has parts that cannot be fitted together. */
      readonly ok: false;
      readonly reason: "no-valid-combinations";
      readonly message: string;
    };

/** `timeoutMs` is for each ergonomics asked about, not for all of them together. */
export type LeastRecoilInput = Omit<OptimizationInput, "objective" | "onProgress">;

export type LeastRecoilResult =
  | { readonly ok: true; readonly build: BuildV6; readonly stats: WeaponSpec }
  | {
      readonly ok: false;
      /**
       * `none`: no build reaches the ergonomics and keeps the constraints. `over-budget`: the one
       * with the least recoil costs more than the budget, or its price is not known; a cheaper
       * one may still fit. `timeout`: the safety net fired first.
       */
      readonly reason: "none" | "over-budget" | "timeout";
    };

export type OptimizationReason = Extract<OptimizationResult, { ok: false }>["reason"];

/** A limit on a finished build's figure, as `weaponSpec` gives it. */
export interface BuildLimit {
  /** `recoil` is vertical and horizontal together. */
  readonly stat: "ergonomics" | "recoil" | "weight";
  readonly compare: ">=" | "<=";
  readonly value: number;
}

export interface FindBuildInput extends Pick<
  OptimizationInput,
  "weapon" | "weaponItem" | "presets" | "slotTree" | "parts"
> {
  /** Whose prices count. What the profile can't buy may still be on the build. */
  readonly profile: PriceGate;
  /** The build has at least one part from each of these. At most 31. */
  readonly needs: readonly ReadonlySet<string>[];
  readonly limits: readonly BuildLimit[];
  /** Wall-clock safety net in milliseconds. Default 5000. */
  readonly timeoutMs?: number;
}

export type FindBuildResult =
  | {
      readonly ok: true;
      /** Slot path → part id. */
      readonly attachments: Readonly<Record<string, string>>;
      /**
       * No build has fewer parts to find, and among those that have as few none is more than 1%
       * cheaper. When `false`, one may be.
       */
      readonly proven: boolean;
    }
  | {
      readonly ok: false;
      /** `none`: no build can do it. `not-found`: the search ended without knowing. */
      readonly reason: "none" | "not-found";
    };
