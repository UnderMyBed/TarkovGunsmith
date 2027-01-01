import type { ArmorLayer } from "../types.js";

/**
 * Single armor layers sampled from the live `json.tarkov.dev` items document on 2026-12-30:
 * the front soft panel of a vest, or a plate. Ids are upstream's.
 */

const ARAMID = 0.1875;
const ARMORED_STEEL = 0.525;
const CERAMIC = 0.6;

function fresh(layer: Omit<ArmorLayer, "currentDurability">): ArmorLayer {
  return { ...layer, currentDurability: layer.maxDurability };
}

/** PACA Soft Armor, 5648a7494bdc2d9d488b4583. */
export const PACA_SOFT = fresh({
  armorClass: 2,
  maxDurability: 40,
  materialDestructibility: ARAMID,
  bluntThroughput: 0.35,
});

/** DRD body armor, 62a09d79de7ac81993580530. */
export const DRD_SOFT = fresh({
  armorClass: 3,
  maxDurability: 48,
  materialDestructibility: ARAMID,
  bluntThroughput: 0.33,
});

/** Crye Precision AVS plate carrier, 544a5caa4bdc2d1a388b4568. */
export const AVS_SOFT = fresh({
  armorClass: 3,
  maxDurability: 42,
  materialDestructibility: ARAMID,
  bluntThroughput: 0.34,
});

/** 6B12 ballistic plates (Front), 654a4dea7c17dec2f50cc86a. */
export const SIX_B12_PLATE = fresh({
  armorClass: 3,
  maxDurability: 50,
  materialDestructibility: ARMORED_STEEL,
  bluntThroughput: 0.18,
});

/** SPRTN Elaphros plate, 656fb0bd7c2d57afe200c0dc. */
export const ELAPHROS_PLATE = fresh({
  armorClass: 4,
  maxDurability: 45,
  materialDestructibility: CERAMIC,
  bluntThroughput: 0.3,
});

/** SAPI level III+ plate, 655746010177119f4a097ff7. */
export const SAPI_PLATE = fresh({
  armorClass: 5,
  maxDurability: 50,
  materialDestructibility: CERAMIC,
  bluntThroughput: 0.3,
});

/** ESAPI level IV plate, 64afdcb83efdfea28601d041. */
export const ESAPI_PLATE = fresh({
  armorClass: 6,
  maxDurability: 55,
  materialDestructibility: CERAMIC,
  bluntThroughput: 0.3,
});

/** The same layer at a share of its durability, 0 to 1. */
export function worn(layer: ArmorLayer, share: number): ArmorLayer {
  return { ...layer, currentDurability: layer.maxDurability * share };
}
