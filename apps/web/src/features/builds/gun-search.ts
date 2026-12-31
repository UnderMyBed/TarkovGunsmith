import type { WeaponClass } from "@tarkov/data";
import { caliberName } from "./calibers.js";

export interface SearchedGun {
  readonly name: string;
  readonly shortName: string;
  readonly class: WeaponClass;
  readonly properties: { readonly caliber: string };
}

/** The picker's filters, in order. A gun of any other kind is listed under "All". */
export const GUN_CLASSES: readonly { readonly id: WeaponClass; readonly label: string }[] = [
  { id: "assault-rifle", label: "Assault rifles" },
  { id: "carbine", label: "Carbines" },
  { id: "smg", label: "SMGs" },
  { id: "marksman-rifle", label: "Marksman rifles" },
  { id: "sniper-rifle", label: "Sniper rifles" },
  { id: "shotgun", label: "Shotguns" },
  { id: "machine-gun", label: "Machine guns" },
  { id: "pistol", label: "Pistols" },
  { id: "launcher", label: "Launchers" },
];

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Guns whose name or caliber holds every word of `search`, whatever the case and punctuation:
 * "ak74" finds the AK-74, "m4 5.56" the M4A1.
 */
export function searchGuns<G extends SearchedGun>(guns: readonly G[], search: string): G[] {
  const words = search.split(/\s+/).map(plain).filter(Boolean);
  return guns.filter((gun) => {
    const { caliber } = gun.properties;
    const text = [gun.name, gun.shortName, caliber, caliberName(caliber)].map(plain).join(" ");
    return words.every((word) => text.includes(word));
  });
}

/** By name, with numbers in counting order: AK-74 before AK-101. */
export function byName(a: SearchedGun, b: SearchedGun): number {
  return a.shortName.localeCompare(b.shortName, "en", { numeric: true });
}
