import type { ArmorLayer } from "@tarkov/ballistics";
import type { AmmoData, AmmoLayer } from "@tarkov/data";

/** The classes the page offers; 0 is no armor. */
export const ARMOR_CLASSES = [0, 2, 3, 4, 5, 6] as const;
export type ArmorClass = (typeof ARMOR_CLASSES)[number];

/** What the target wears on the chest. `null` in its place is no armor. */
export interface Armor {
  readonly vestId: string;
  /** The front plate; `null` for none. */
  readonly plateId: string | null;
}

/** What a round meets: the plate, then the soft vest behind it. */
export interface Target {
  readonly plate: ArmorLayer | null;
  readonly soft: ArmorLayer | null;
}

const AVS = "544a5caa4bdc2d1a388b4568";

const PRESETS: Readonly<Record<Exclude<ArmorClass, 0>, Armor>> = {
  2: { vestId: "5648a7494bdc2d9d488b4583", plateId: null }, // PACA
  3: { vestId: "62a09d79de7ac81993580530", plateId: null }, // DRD
  4: { vestId: AVS, plateId: "656fb0bd7c2d57afe200c0dc" }, // SPRTN Elaphros
  5: { vestId: AVS, plateId: "655746010177119f4a097ff7" }, // SAPI III+
  6: { vestId: AVS, plateId: "64afdcb83efdfea28601d041" }, // ESAPI IV
};

type ArmorData = Pick<AmmoData, "vests" | "plates">;

function layersOf(armor: Armor | null, data: ArmorData) {
  const plate = data.plates.find((p) => p.id === armor?.plateId)?.layer ?? null;
  const soft = data.vests.find((v) => v.id === armor?.vestId)?.soft ?? null;
  return { plate, soft };
}

/** The class a round meets first: the plate's, or the vest's without one. 0 for no armor. */
export function armorClassOf(armor: Armor | null, data: ArmorData): number {
  const { plate, soft } = layersOf(armor, data);
  return (plate ?? soft)?.armorClass ?? 0;
}

/**
 * Armor to stand for a class. When the usual vest or plate is not in the data, or is no longer of
 * that class, it is the first vest and plate that are. `null` for class 0, or if there are none.
 */
export function armorPreset(cls: ArmorClass, data: ArmorData): Armor | null {
  if (cls === 0) return null;
  const preset = PRESETS[cls];
  const usual = data.vests.find((v) => v.id === preset.vestId);
  const vests = usual ? [usual, ...data.vests] : data.vests;
  const ofClass = new Set(data.plates.filter((p) => p.layer.armorClass === cls).map((p) => p.id));

  const plated = (): Armor | undefined => {
    for (const { id: vestId, plates } of vests) {
      const fitting = plates.filter((id) => ofClass.has(id));
      const plateId = fitting.find((id) => id === preset.plateId) ?? fitting[0];
      if (plateId !== undefined) return { vestId, plateId };
    }
    return undefined;
  };
  const soft = (): Armor | undefined => {
    const vest = vests.find((v) => v.soft?.armorClass === cls);
    return vest && { vestId: vest.id, plateId: null };
  };
  return (preset.plateId === null ? (soft() ?? plated()) : (plated() ?? soft())) ?? null;
}

/**
 * The target in another vest. It keeps its plate if the vest takes it; a vest with no soft armor
 * gets its first plate instead, and any other goes without.
 */
export function withVest(armor: Armor | null, vestId: string, data: ArmorData): Armor {
  const vest = data.vests.find((v) => v.id === vestId);
  const plates = vest?.plates ?? [];
  const kept = plates.find((id) => id === armor?.plateId);
  const needed = vest?.soft === null ? plates[0] : undefined;
  return { vestId, plateId: kept ?? needed ?? null };
}

function worn(layer: AmmoLayer | null, condition: number): ArmorLayer | null {
  return (
    layer && {
      armorClass: layer.armorClass,
      maxDurability: layer.durability,
      currentDurability: layer.durability * condition,
      materialDestructibility: layer.destructibility,
      bluntThroughput: layer.bluntThroughput,
    }
  );
}

/** What a round meets, both layers at `condition`, a fraction of their durability. */
export function targetOf(armor: Armor | null, data: ArmorData, condition: number): Target {
  const { plate, soft } = layersOf(armor, data);
  return { plate: worn(plate, condition), soft: worn(soft, condition) };
}
