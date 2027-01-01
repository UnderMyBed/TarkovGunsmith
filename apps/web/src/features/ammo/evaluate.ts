import { simulateKill, type KillSimulation } from "@tarkov/ballistics";
import type { AmmoRound, PriceGate } from "@tarkov/data";
import { roundAccess, type RoundAccess } from "./access.js";
import type { Target } from "./armor.js";

const CHEST_HEALTH = 85;

/** A round as the page ranks it. */
export interface AmmoRow {
  readonly round: AmmoRound;
  readonly access: RoundAccess;
  /** `null` for an explosive, which does not kill by hits. */
  readonly kill: KillSimulation | null;
}

/** Grenades and flashbangs: armor and hits to kill say nothing about them. */
export function isExplosive(round: AmmoRound): boolean {
  return round.kind === "grenade" || round.kind === "flashbang";
}

/** What each round does to the target's chest. The slow part: it does not depend on a profile. */
export function simulateRound(round: AmmoRound, target: Target): KillSimulation | null {
  if (isExplosive(round)) return null;
  const ammo = {
    id: round.id,
    name: round.name,
    penetrationPower: round.penetration,
    damage: round.damage,
    armorDamagePercent: round.armorDamage,
    projectileCount: round.projectiles,
  };
  return simulateKill({ ammo, ...target, health: CHEST_HEALTH });
}

/** Every round against one target, and how the player can get it. */
export function evaluateRounds(
  rounds: readonly AmmoRound[],
  target: Target,
  gate: PriceGate,
): AmmoRow[] {
  return rounds.map((round) => ({
    round,
    access: roundAccess(round, gate),
    kill: simulateRound(round, target),
  }));
}

const SHOTGUN_CALIBERS: ReadonlySet<string> = new Set(["Caliber12g", "Caliber20g", "Caliber23x75"]);

/** What `count` of this round are called: "hits", or "shells" when one may hold many pellets. */
export function hitUnit(round: AmmoRound, count: number | null): string {
  const unit = round.projectiles > 1 || SHOTGUN_CALIBERS.has(round.caliber) ? "shell" : "hit";
  return count === 1 ? unit : `${unit}s`;
}
