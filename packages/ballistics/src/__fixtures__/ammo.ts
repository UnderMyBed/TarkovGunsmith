import type { BallisticAmmo } from "../types.js";

/**
 * Ammunition fixtures sampled from the live `json.tarkov.dev` items document on
 * 2026-08-19. `id` is the real upstream item id so any value here can be
 * re-checked directly against upstream. The rounds below M995 were sampled on 2026-12-30.
 *
 * These replace hand-invented values. The previous set carried magnitudes that
 * cannot occur upstream (M995 at armorDamage 64 / damage 49 against a real
 * 52 / 42), which is the class of fixture that let a 100× unit error pass a
 * green suite — see docs/operations/data-api-audit.md §B and §G.
 */

export const PS_545: BallisticAmmo = {
  id: "56dff3afd2720bba668b4567",
  name: "5.45x39mm PS gs",
  penetrationPower: 28,
  damage: 56,
  armorDamagePercent: 40,
  projectileCount: 1,
};

export const BT_545: BallisticAmmo = {
  id: "56dff061d2720bb5668b4567",
  name: "5.45x39mm BT gs",
  penetrationPower: 37,
  damage: 54,
  armorDamagePercent: 44,
  projectileCount: 1,
};

export const BP_545: BallisticAmmo = {
  id: "56dfef82d2720bbd668b4567",
  name: "5.45x39mm BP gs",
  penetrationPower: 45,
  damage: 48,
  armorDamagePercent: 46,
  projectileCount: 1,
};

export const M855: BallisticAmmo = {
  id: "54527a984bdc2d4e668b4567",
  name: "5.56x45mm M855",
  penetrationPower: 31,
  damage: 54,
  armorDamagePercent: 37,
  projectileCount: 1,
};

export const M995: BallisticAmmo = {
  id: "59e690b686f7746c9f75e848",
  name: "5.56x45mm M995",
  penetrationPower: 53,
  damage: 42,
  armorDamagePercent: 52,
  projectileCount: 1,
};

export const HP_556: BallisticAmmo = {
  id: "59e6927d86f77411da468256",
  name: "5.56x45mm HP",
  penetrationPower: 7,
  damage: 79,
  armorDamagePercent: 22,
  projectileCount: 1,
};

export const PS_762: BallisticAmmo = {
  id: "5656d7c34bdc2d9d198b4587",
  name: "7.62x39mm PS gzh",
  penetrationPower: 35,
  damage: 61,
  armorDamagePercent: 52,
  projectileCount: 1,
};

export const BP_762: BallisticAmmo = {
  id: "59e0d99486f7744a32234762",
  name: "7.62x39mm BP gzh",
  penetrationPower: 47,
  damage: 58,
  armorDamagePercent: 63,
  projectileCount: 1,
};

export const PST_9X19: BallisticAmmo = {
  id: "56d59d3ad2720bdb418b4577",
  name: "9x19mm Pst gzh",
  penetrationPower: 20,
  damage: 54,
  armorDamagePercent: 33,
  projectileCount: 1,
};

export const AP_63_9X19: BallisticAmmo = {
  id: "5c925fa22e221601da359b7b",
  name: "9x19mm AP 6.3",
  penetrationPower: 30,
  damage: 52,
  armorDamagePercent: 48,
  projectileCount: 1,
};

export const BUCKSHOT_7MM: BallisticAmmo = {
  id: "560d5e524bdc2d25448b4571",
  name: "12/70 7mm buckshot",
  penetrationPower: 3,
  damage: 39,
  armorDamagePercent: 26,
  projectileCount: 8,
};

export const MAGNUM_BUCKSHOT: BallisticAmmo = {
  id: "5d6e6806a4b936088465b17e",
  name: "12/70 8.5mm Magnum buckshot",
  penetrationPower: 2,
  damage: 50,
  armorDamagePercent: 26,
  projectileCount: 8,
};

export const LEAD_SLUG: BallisticAmmo = {
  id: "58820d1224597753c90aeb13",
  name: "12/70 lead slug",
  penetrationPower: 15,
  damage: 167,
  armorDamagePercent: 55,
  projectileCount: 1,
};

export const R37X_57: BallisticAmmo = {
  id: "5cc86840d7f00c002412c56c",
  name: "5.7x28mm R37.X",
  penetrationPower: 14,
  damage: 78,
  armorDamagePercent: 12,
  projectileCount: 1,
};
