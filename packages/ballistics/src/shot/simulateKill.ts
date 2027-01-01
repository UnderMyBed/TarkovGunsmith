import { armorDamage } from "../armor/armorDamage.js";
import { armorResistance } from "../armor/armorResistance.js";
import { penetrationChance } from "../armor/penetrationChance.js";
import type { ArmorLayer, BallisticAmmo, KillSimulation } from "../types.js";

const MAX_SHOTS = 40;
const CERTAIN = 0.9999;
/** Health is counted in whole hundredths, truncating each hit's damage as the original does. */
const HEALTH_SCALE = 100;
/**
 * The share of a plate's blunt damage that reaches the body through a soft vest behind it.
 * An estimate: the original has no such figure, and no other source is known.
 */
const BLUNT_THROUGH_SOFT = 0.8;
/** The original ignores a hit that wears the soft vest less than this on average. */
const MIN_SOFT_WEAR = 0.01;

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

/** What one projectile meets at one layer. */
interface LayerHit {
  readonly penetrationChance: number;
  /** Average durability lost, weighing a stop against a penetration. */
  readonly wear: number;
  /** Damage to the body when the layer stops the round. */
  readonly blunt: number;
  /** Damage and penetration power left when the round gets through. */
  readonly damage: number;
  readonly penetrationPower: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function hitLayer(
  layer: ArmorLayer,
  durability: number,
  damage: number,
  penetrationPower: number,
  armorDamagePercent: number,
): LayerHit {
  const { armorClass, maxDurability, materialDestructibility } = layer;
  const chance = penetrationChance(penetrationPower, armorClass, durability, maxDurability);
  const resistance = armorResistance(armorClass, Math.min(1, durability / maxDurability) * 100);
  const kept = clamp(penetrationPower / (resistance + 12), 0.6, 1);
  const bluntShare = clamp(1 - 0.03 * (resistance - penetrationPower), 0.2, 1);
  return {
    penetrationChance: chance,
    wear: armorDamage(
      armorDamagePercent,
      materialDestructibility,
      penetrationPower,
      armorClass,
      chance,
    ),
    blunt: layer.bluntThroughput * bluntShare * damage,
    damage: damage * kept,
    penetrationPower: penetrationPower * kept,
  };
}

/** One way a hit can end: its chance, and the damage it does. */
interface Outcome {
  readonly chance: number;
  readonly damage: number;
}

/** Spread the chance of each remaining health over the ways the next hit can end. */
function applyHit(
  healthChances: ReadonlyMap<number, number>,
  outcomes: readonly Outcome[],
): Map<number, number> {
  const next = new Map<number, number>([[0, healthChances.get(0)!]]);
  const possible = outcomes
    .filter((outcome) => outcome.chance > 0)
    .map(({ chance, damage }) => ({ chance, loss: Math.trunc(damage * HEALTH_SCALE) }));
  for (const [health, chance] of healthChances) {
    if (health === 0) continue;
    for (const outcome of possible) {
      const left = Math.max(0, health - outcome.loss);
      next.set(left, (next.get(left) ?? 0) + chance * outcome.chance);
    }
  }
  return next;
}

/**
 * Chance that a target is dead after each chest hit, through a plate and then a soft vest.
 *
 * Ported from `MultiLayerSimulation_EngineV2` in the original's `Ballistics.cs`. Every hit
 * wears both layers by its average, and a round that gets through the plate reaches the vest
 * with less damage and penetration. Two things are added to the original: a round the plate
 * stops still deals blunt damage, and a shell's projectiles land one after another, all of
 * them hitting. With a plate's `bluntThroughput` at 0 and one projectile it is the original.
 *
 * @example
 *   simulateKill({ ammo: m855, plate: class4Plate, soft: class3Vest, health: 85 }).hitsToKill; // 7
 *
 * @see https://github.com/Xerxes-17/TarkovGunsmith
 */
export function simulateKill({ ammo, plate, soft, health }: KillScenario): KillSimulation {
  let healthChances: ReadonlyMap<number, number> = new Map([
    [0, 0],
    [Math.round(health * HEALTH_SCALE), 1],
  ]);
  let plateDurability = plate?.currentDurability ?? 0;
  let softDurability = soft?.currentDurability ?? 0;
  let plateBrokenAfter: number | null = null;
  const curve: number[] = [];

  while (curve.length < MAX_SHOTS && (curve.at(-1) ?? 0) < CERTAIN) {
    const shot = curve.length + 1;
    for (let projectile = 0; projectile < ammo.projectileCount; projectile++) {
      let { damage, penetrationPower } = ammo;
      let throughPlate = 1;
      let plateBlunt = 0;
      if (plate && plateDurability > 0) {
        const hit = hitLayer(
          plate,
          plateDurability,
          damage,
          penetrationPower,
          ammo.armorDamagePercent,
        );
        throughPlate = hit.penetrationChance;
        plateBlunt = hit.blunt * (softDurability > 0 ? BLUNT_THROUGH_SOFT : 1);
        ({ damage, penetrationPower } = hit);
        plateDurability = Math.max(0, plateDurability - hit.wear);
        if (plateDurability === 0) plateBrokenAfter = shot;
      }

      let throughSoft = 1;
      let softBlunt = 0;
      if (soft && softDurability > 0) {
        const hit = hitLayer(
          soft,
          softDurability,
          damage,
          penetrationPower,
          ammo.armorDamagePercent,
        );
        const wear = hit.wear * throughPlate;
        const counts = wear >= MIN_SOFT_WEAR;
        throughSoft = hit.penetrationChance;
        softBlunt = counts ? hit.blunt : 0;
        damage = counts ? hit.damage : 0;
        if (counts) softDurability = Math.max(0, softDurability - wear);
      }

      healthChances = applyHit(healthChances, [
        { chance: 1 - throughPlate, damage: plateBlunt },
        { chance: throughPlate * (1 - throughSoft), damage: softBlunt },
        { chance: throughPlate * throughSoft, damage },
      ]);
    }
    // Chances summed in floating point can pass 1 by a rounding error.
    curve.push(Math.min(1, healthChances.get(0)!));
  }

  const killingShot = curve.findIndex((chance) => chance > 0.5);
  return { curve, hitsToKill: killingShot === -1 ? null : killingShot + 1, plateBrokenAfter };
}
