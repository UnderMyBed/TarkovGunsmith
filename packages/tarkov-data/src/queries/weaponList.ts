import { z } from "zod";
import { buyForEntrySchema } from "./shared/buy-for.js";

/**
 * Units are upstream's: `fireRate` rounds per minute, `effectiveDistance` and `sightingRange`
 * metres, `centerOfImpact` centimetres at 100 m. Live ranges are in
 * docs/operations/data-api-audit.md.
 */
const weaponPropertiesSchema = z.object({
  propertiesType: z.literal("ItemPropertiesWeapon"),
  caliber: z.string(),
  ergonomics: z.number(),
  recoilVertical: z.number(),
  recoilHorizontal: z.number(),
  fireRate: z.number(),
  centerOfImpact: z.number(),
  deviationCurve: z.number(),
  effectiveDistance: z.number(),
  sightingRange: z.number(),
});

/**
 * A buildable weapon as upstream sends it, as far as the Builder reads it. `velocity` is a
 * top-level field upstream, and a PERCENT (the AKM's 1.8 is +1.8%); `defaultAmmo` is an item
 * id the snapshot generator resolves into {@link SnapshotDefaultAmmo}.
 */
export const weaponRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  shortName: z.string(),
  iconLink: z.string().url(),
  weight: z.number(),
  types: z.array(z.string()),
  velocity: z.number(),
  properties: weaponPropertiesSchema.extend({ defaultAmmo: z.string() }),
});

/** What the snapshot keeps of a weapon's default ammo: its name and speed in m/s. */
export const defaultAmmoSchema = z.object({
  id: z.string(),
  shortName: z.string(),
  initialSpeed: z.number().positive(),
});
export type SnapshotDefaultAmmo = z.infer<typeof defaultAmmoSchema>;

/** The kinds of gun the picker sorts by. `launcher` covers grenade and rocket launchers. */
export const WEAPON_CLASSES = [
  "assault-rifle",
  "carbine",
  "smg",
  "marksman-rifle",
  "sniper-rifle",
  "shotgun",
  "machine-gun",
  "pistol",
  "launcher",
  "other",
] as const;
export type WeaponClass = (typeof WEAPON_CLASSES)[number];

/** Upstream category id → class. An item lists its own category first, then that one's parents. */
const CLASS_BY_CATEGORY: Readonly<Record<string, WeaponClass>> = {
  "5447b5f14bdc2d61278b4567": "assault-rifle",
  "5447b5fc4bdc2d87278b4567": "carbine",
  "5447b5e04bdc2d62278b4567": "smg",
  "5447b6194bdc2d67278b4567": "marksman-rifle",
  "5447b6254bdc2dc3278b4568": "sniper-rifle",
  "5447b6094bdc2dc3278b4567": "shotgun",
  "6ae8645fe91febd4b008632a": "shotgun", // a revolver shotgun
  "5447bed64bdc2d97278b4568": "machine-gun",
  "5447b5cf4bdc2d65278b4567": "pistol",
  "6ae8645f4c3cc7e32e086329": "pistol", // a revolver
  "5447bedf4bdc2d87278b4568": "launcher",
  "6ae86460737688abd408632b": "launcher", // a revolver launcher
  "67446d4f04141c10630604e7": "launcher", // a rocket launcher
};

/**
 * What kind of gun an item is, from its `categories`. A category upstream adds later is `other`,
 * which the picker lists among all guns: a new kind of gun is no reason to stop a release.
 */
export function weaponClassOf(categories: unknown): WeaponClass {
  if (!Array.isArray(categories)) return "other";
  for (const id of categories as unknown[]) {
    const known = CLASS_BY_CATEGORY[String(id)];
    if (known !== undefined) return known;
  }
  return "other";
}

/**
 * A buildable weapon as the snapshot stores it: every field but its offers, with its default
 * ammo resolved and its class read from its categories. `defaultAmmo` is `null` when upstream publishes no ballistic record for it
 * (the RShG-2's rocket, whose `properties` are null).
 */
export const snapshotWeaponSchema = weaponRecordSchema.extend({
  properties: weaponPropertiesSchema,
  defaultAmmo: defaultAmmoSchema.nullable(),
  class: z.enum(WEAPON_CLASSES),
});

const weaponListItemSchema = snapshotWeaponSchema.extend({
  buyFor: z.array(buyForEntrySchema),
});

export const weaponListSchema = z.object({
  items: z.array(weaponListItemSchema),
});

export type WeaponListItem = z.infer<typeof weaponListItemSchema>;

/**
 * Whether an `ItemPropertiesWeapon` item belongs in the Builder at all.
 *
 * Upstream types the SP-81 signal pistol and every RSP-30/ROP-30 signal cartridge as
 * weapons. They are special-equipment items — `types` carries `"specialSlot"`, the slot
 * they occupy instead of a weapon slot — and have nothing to build. On the 2026-10-16
 * document that flag selects exactly those 8 of 172 weapons.
 */
export function isBuildableWeapon(item: { types: readonly string[] }): boolean {
  return !item.types.includes("specialSlot");
}
