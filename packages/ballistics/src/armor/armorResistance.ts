/**
 * How much penetration power an armor layer resists: the original's `CalculateFactor_A`.
 * About ten points per class when fresh, falling as the layer wears.
 *
 * `durabilityPercent` runs 0 to 100, not 0 to 1.
 *
 * @example
 *   armorResistance(4, 100); // 40.24
 *   armorResistance(4, 50); // 34.61
 */
export function armorResistance(armorClass: number, durabilityPercent: number): number {
  return (121 - 5000 / (45 + durabilityPercent * 2)) * armorClass * 0.1;
}
