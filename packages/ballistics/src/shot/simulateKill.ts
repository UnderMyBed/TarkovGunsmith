import type { ArmorLayer, BallisticAmmo, KillSimulation } from "../types.js";

/** A round, what the target wears on the chest, and the health behind it. */
export interface KillScenario {
  readonly ammo: BallisticAmmo;
  /** The plate in front, or `null` for none. */
  readonly plate: ArmorLayer | null;
  /** The soft vest behind the plate, or `null` for none. */
  readonly soft: ArmorLayer | null;
  /** Health of the body part hit: 85 for a chest. */
  readonly health: number;
}

export function simulateKill(_scenario: KillScenario): KillSimulation {
  throw new Error("simulateKill is not implemented");
}
