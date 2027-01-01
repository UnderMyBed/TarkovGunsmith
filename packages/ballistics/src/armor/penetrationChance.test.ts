import { describe, expect, it } from "vitest";
import { AP_63_9X19, BP_762, HP_556, M855, M995, PST_9X19 } from "../__fixtures__/ammo.js";
import { penetrationChance } from "./penetrationChance.js";

/**
 * Chance against `armorClass` at 100%, 75% and 50% durability, computed by an independent
 * Python port of the original's `PenetrationChance` rather than by this package.
 */
const ORIGINAL = [
  { ammo: HP_556, armorClass: 2, chances: [0.014162165764, 0.034297541091, 0.08823039239] },
  { ammo: PST_9X19, armorClass: 2, chances: [0.885851961683, 0.929462832339, 0.954821623306] },
  { ammo: M855, armorClass: 2, chances: [0.975956820412, 0.977593683976, 0.979905225982] },
  { ammo: M995, armorClass: 2, chances: [0.984810911345, 0.985210148972, 0.985839060974] },
  { ammo: HP_556, armorClass: 3, chances: [0, 0, 0] },
  { ammo: PST_9X19, armorClass: 3, chances: [0.093024056643, 0.163446390533, 0.327235624257] },
  { ammo: M855, armorClass: 3, chances: [0.919275123558, 0.940986967345, 0.959425915061] },
  { ammo: BP_762, armorClass: 3, chances: [0.976310727548, 0.977885555033, 0.980118733317] },
  { ammo: PST_9X19, armorClass: 4, chances: [0, 0, 0.000618121284] },
  { ammo: M855, armorClass: 4, chances: [0.132860907955, 0.246892728468, 0.519211224732] },
  { ammo: BP_762, armorClass: 4, chances: [0.956428787649, 0.96290675085, 0.97035409779] },
  { ammo: M995, armorClass: 4, chances: [0.968427835052, 0.971613381674, 0.975747917193] },
  { ammo: M855, armorClass: 5, chances: [0, 0, 0.030060642093] },
  { ammo: BP_762, armorClass: 5, chances: [0.547942107455, 0.82030834977, 0.941739687968] },
  { ammo: M995, armorClass: 5, chances: [0.931468531469, 0.947464735036, 0.962323814193] },
  { ammo: M855, armorClass: 6, chances: [0, 0, 0] },
  { ammo: BP_762, armorClass: 6, chances: [0.010822757185, 0.091570177515, 0.407204565993] },
  { ammo: M995, armorClass: 6, chances: [0.233777859225, 0.465231715976, 0.915614362578] },
];

describe("penetrationChance", () => {
  it.each(ORIGINAL)(
    "matches the original for $ammo.name against class $armorClass",
    ({ ammo, armorClass, chances }) => {
      const actual = [80, 60, 40].map((durability) =>
        penetrationChance(ammo.penetrationPower, armorClass, durability, 80),
      );
      actual.forEach((chance, i) => expect(chance).toBeCloseTo(chances[i]!, 10));
    },
  );

  it("is 1 against broken armor, whatever the round", () => {
    expect(penetrationChance(HP_556.penetrationPower, 6, 0, 80)).toBe(1);
  });

  it("treats durability above the maximum as full", () => {
    const { penetrationPower } = AP_63_9X19;
    expect(penetrationChance(penetrationPower, 4, 100, 80)).toBe(
      penetrationChance(penetrationPower, 4, 80, 80),
    );
  });
});
