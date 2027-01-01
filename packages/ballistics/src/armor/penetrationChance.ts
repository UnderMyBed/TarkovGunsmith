import { armorResistance } from "./armorResistance.js";

/**
 * Probability that a single shot penetrates the armor, in the range [0, 1].
 *
 * Ported from `PenetrationChance` in the original's `Ballistics.cs`. A round weaker than the
 * armor's resistance climbs a curve from 0 (15 points short) to 0.9; a stronger one climbs
 * from 0.9 towards 1. Only broken armor gives exactly 1.
 *
 * @example
 *   penetrationChance(31, 4, 80, 80); // 0.13, M855 against fresh class 4
 *   penetrationChance(31, 4, 40, 80); // 0.52, the same armor at half durability
 *
 * @see https://github.com/Xerxes-17/TarkovGunsmith
 */
export function penetrationChance(
  penetrationPower: number,
  armorClass: number,
  currentDurability: number,
  maxDurability: number,
): number {
  if (currentDurability <= 0) return 1;
  const durabilityPercent = Math.min(1, currentDurability / maxDurability) * 100;
  const resistance = armorResistance(armorClass, durabilityPercent);
  if (resistance <= penetrationPower) {
    return (100 + penetrationPower / (0.9 * resistance - penetrationPower)) / 100;
  }
  const shortfall = resistance - penetrationPower;
  return shortfall < 15 ? (0.4 * (shortfall - 15) ** 2) / 100 : 0;
}
