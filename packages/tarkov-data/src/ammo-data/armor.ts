import { z } from "zod";
import { byId, checkItemNames, propertiesTypeOf, type Fail } from "../snapshot/records.js";
import { namedItemSchema, once, read, type AmmoDocuments } from "./read.js";
import type { AmmoLayer, AmmoPlate, AmmoVest } from "./types.js";

/** An armor slot is soft armor with its own figures, or takes a plate. `nameId` says which. */
const vestSchema = namedItemSchema.extend({
  properties: z.object({ armorSlots: z.array(z.looseObject({ nameId: z.string().min(1) })) }),
});

const softSlotSchema = z.object({
  class: z.number().int().positive(),
  durability: z.number().positive(),
  armorMaterial: z.string(),
  bluntThroughput: z.number(),
});

const plateSlotSchema = z.object({ allowedPlates: z.array(z.string()) });

const plateSchema = namedItemSchema.extend({
  properties: z.object({
    propertiesType: z.literal("ItemPropertiesArmorAttachment"),
    class: z.number().int().positive(),
    durability: z.number().positive(),
    material: z.string(),
    bluntThroughput: z.number(),
  }),
});

/**
 * The vests that protect the chest, how many of them are rigs, and every plate they take. Vests
 * alike in all of it are one.
 */
export function readArmor(
  docs: AmmoDocuments,
  fail: Fail,
): { vests: AmmoVest[]; rigCount: number; plates: AmmoPlate[] } {
  const items = docs.items.items;
  const materials = docs.items.armorMaterials ?? {};
  const layer = (
    at: string,
    raw: { class: number; durability: number; bluntThroughput: number },
    material: string,
  ): AmmoLayer | null => {
    const destructibility: unknown = materials[material]?.destructibility;
    if (typeof destructibility !== "number") {
      fail(`${at}: material ${material} is not in armorMaterials`);
      return null;
    }
    return {
      armorClass: raw.class,
      durability: raw.durability,
      material,
      destructibility,
      bluntThroughput: raw.bluntThroughput,
    };
  };

  const plates: AmmoPlate[] = [];
  const addPlate = once((id) => {
    const at = `items/${id}`;
    const plate = read(plateSchema, items[id], at, fail);
    if (plate === null) return;
    checkItemNames(plate, fail);
    const own = layer(at, plate.properties, plate.properties.material);
    if (own !== null) plates.push({ id, shortName: plate.shortName, name: plate.name, layer: own });
  });

  const vests = new Map<string, AmmoVest>();
  let rigCount = 0;
  for (const id of Object.keys(items).sort()) {
    const raw = items[id];
    const type = propertiesTypeOf(raw);
    if (type !== "ItemPropertiesArmor" && type !== "ItemPropertiesChestRig") continue;
    const at = `items/${id}`;
    const { armorSlots, class: armorClass } = (raw as { properties: Record<string, unknown> })
      .properties;
    // A rig that is no armor has neither.
    if (type === "ItemPropertiesChestRig" && armorSlots === undefined) {
      if (typeof armorClass === "number") {
        fail(`${at}: has an armor class and no properties.armorSlots`);
      }
      continue;
    }
    const vest = read(vestSchema, raw, at, fail);
    if (vest === null) continue;
    const slotOf = (name: string) =>
      vest.properties.armorSlots.find((slot) => slot.nameId.toLowerCase() === name);
    const softSlot = slotOf("soft_armor_front");
    const plateSlot = slotOf("front_plate");
    if (softSlot === undefined && plateSlot === undefined) continue;
    checkItemNames(vest, fail);

    const softAt = `${at}: soft_armor_front`;
    const soft = softSlot && read(softSlotSchema, softSlot, softAt, fail);
    const plateAt = `${at}: front_plate`;
    const takes = plateSlot && read(plateSlotSchema, plateSlot, plateAt, fail);
    for (const plate of takes?.allowedPlates ?? []) {
      if (items[plate] === undefined) {
        fail(`${plateAt}: takes ${plate}, which is not in the items document`);
      } else addPlate(plate);
    }
    const { shortName, name } = vest;
    const held = {
      soft: soft ? layer(softAt, soft, soft.armorMaterial) : null,
      plates: [...(takes?.allowedPlates ?? [])].sort(),
    };
    const key = JSON.stringify([shortName, held]);
    if (vests.has(key)) continue;
    vests.set(key, { id, shortName, name, ...held });
    if (type === "ItemPropertiesChestRig") rigCount++;
  }
  return { vests: [...vests.values()], rigCount, plates: plates.sort(byId) };
}
