import type { SnapshotSource } from "../snapshot/types.js";

/**
 * Version of `ammo.json`. Bump it with any change to {@link AmmoData}: a tab opened before a
 * deploy is then asked to reload instead of misreading the new file.
 */
export const AMMO_DATA_SCHEMA = 1;

/** One way to get a round. */
export interface AmmoSource {
  readonly kind: "cash" | "barter" | "craft";
  /** A trader's `normalizedName`, or for a craft the hideout station's name as shown. */
  readonly seller: string;
  /** The trader's loyalty level, or the station's level. */
  readonly level: number;
  /** The quest that opens it. A profile lists finished quests by `normalizedName`. */
  readonly quest: {
    readonly id: string;
    readonly name: string;
    readonly normalizedName: string;
  } | null;
  /**
   * Whole roubles per round, or `null` when upstream gives no price. An estimate for a barter or
   * craft, from what its items cost: `null` when one of them has no price.
   */
  readonly priceRUB: number | null;
  /** Rounds per trade or craft; 1 for cash. */
  readonly gives: number;
  /** What a barter or craft takes, as shown: "180x M855, Kite, Eagle". Tools are left out. */
  readonly needs: string | null;
}

/** A round. Units are upstream's: `armorDamage` is a percent, the modifiers are fractions. */
export interface AmmoRound {
  readonly id: string;
  readonly shortName: string;
  readonly name: string;
  /** Upstream's id, e.g. `Caliber556x45NATO`. */
  readonly caliber: string;
  /** Upstream's `ammoType`: bullet, buckshot, grenade, ... */
  readonly kind: string;
  /** Per projectile. */
  readonly damage: number;
  readonly penetration: number;
  readonly armorDamage: number;
  readonly projectiles: number;
  readonly fragmentation: number;
  readonly recoil: number;
  readonly accuracy: number;
  /** Metres per second. */
  readonly speed: number;
  readonly lightBleed: number;
  readonly heavyBleed: number;
  /** Trader offers first, then barters, then crafts. */
  readonly sources: readonly AmmoSource[];
}

/** One layer of chest armor. */
export interface AmmoLayer {
  readonly armorClass: number;
  readonly durability: number;
  /** Upstream's material id, e.g. `Ceramic`. */
  readonly material: string;
  readonly destructibility: number;
  readonly bluntThroughput: number;
}

/** A vest or rig that protects the chest: with soft armor, a front plate slot, or both. */
export interface AmmoVest {
  readonly id: string;
  readonly shortName: string;
  readonly name: string;
  readonly soft: AmmoLayer | null;
  /** Ids of the plates its front slot takes. Empty when it has no such slot. */
  readonly plates: readonly string[];
}

export interface AmmoPlate {
  readonly id: string;
  readonly shortName: string;
  readonly name: string;
  readonly layer: AmmoLayer;
}

/** A buildable gun and the caliber of the rounds it takes. */
export interface AmmoGun {
  readonly id: string;
  readonly shortName: string;
  readonly name: string;
  readonly caliber: string;
}

/** The Ammo page's data, generated at build time and served as `/data/ammo.json`. Lists are sorted by id. */
export interface AmmoData {
  readonly schema: number;
  readonly source: SnapshotSource;
  /** The newest `updated` in the items document: in effect, when the prices were read. */
  readonly dataAsOf: string;
  readonly rounds: readonly AmmoRound[];
  readonly vests: readonly AmmoVest[];
  readonly plates: readonly AmmoPlate[];
  readonly guns: readonly AmmoGun[];
}
