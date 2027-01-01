import { beforeAll, describe, expect, it } from "vitest";
import type { AmmoData } from "@tarkov/data";
import { capturedAmmoData } from "../../test/captured-data.js";
import { ARMOR_CLASSES, armorClassOf, armorPreset, targetOf, withVest } from "./armor.js";

const PACA = "5648a7494bdc2d9d488b4583";
const DRD = "62a09d79de7ac81993580530";
const AVS = "544a5caa4bdc2d1a388b4568";
const ZHUK_6B43 = "545cdb794bdc2d3a198b456a";
const HEXGRID = "5fd4c474dd870108a754b241";
const ELAPHROS = "656fb0bd7c2d57afe200c0dc";
const SAPI_3 = "655746010177119f4a097ff7";
const ESAPI_4 = "64afdcb83efdfea28601d041";

let data: AmmoData;
beforeAll(async () => {
  data = await capturedAmmoData();
});

const without = (...ids: string[]): AmmoData => ({
  ...data,
  vests: data.vests.filter((v) => !ids.includes(v.id)),
  plates: data.plates.filter((p) => !ids.includes(p.id)),
});

describe("armorPreset", () => {
  it("has a vest and plate for every class the page offers", () => {
    expect(ARMOR_CLASSES.map((cls) => armorPreset(cls, data))).toEqual([
      null,
      { vestId: PACA, plateId: null },
      { vestId: DRD, plateId: null },
      { vestId: AVS, plateId: ELAPHROS },
      { vestId: AVS, plateId: SAPI_3 },
      { vestId: AVS, plateId: ESAPI_4 },
    ]);
    for (const cls of ARMOR_CLASSES) {
      expect(armorClassOf(armorPreset(cls, data), data)).toBe(cls);
    }
  });

  it("takes the first vest that holds a plate of the class when the vest is gone", () => {
    expect(armorPreset(4, without(AVS))).toEqual({ vestId: ZHUK_6B43, plateId: ELAPHROS });
  });

  it("takes the first plate of the class when the plate is gone", () => {
    expect(armorPreset(5, without(SAPI_3))).toEqual({
      vestId: AVS,
      plateId: "656fa53d94b480b8a500c0e4",
    });
  });

  it("takes another vest of the class, with a plate if no soft vest is left", () => {
    const thicker = data.vests.map((v) => (v.id === PACA ? { ...v, id: "another" } : v));
    expect(armorPreset(2, { ...data, vests: thicker })).toEqual({
      vestId: "another",
      plateId: null,
    });
    const softless = data.vests.map((v) => ({ ...v, soft: null }));
    expect(armorPreset(3, { ...data, vests: softless })).toEqual({
      vestId: AVS,
      plateId: "656f9d5900d62bcd2e02407c",
    });
  });

  it("takes a soft vest of the class when no plate of it is left", () => {
    const thick = (id: string) => (v: AmmoData["vests"][number]) =>
      v.id === id ? { ...v, soft: { ...v.soft!, armorClass: 4 } } : v;
    const unplated = {
      vests: data.vests.map(thick(PACA)),
      plates: data.plates.filter((p) => p.layer.armorClass !== 4),
    };
    expect(armorPreset(4, unplated)).toEqual({ vestId: PACA, plateId: null });
  });

  it("does not trust a preset whose class has changed", () => {
    const changed = data.plates.map((p) =>
      p.id === ELAPHROS ? { ...p, layer: { ...p.layer, armorClass: 3 } } : p,
    );
    const preset = armorPreset(4, { ...data, plates: changed });
    expect(armorClassOf(preset, { ...data, plates: changed })).toBe(4);
  });

  it("gives nothing, without failing, when no armor of the class is left", () => {
    for (const cls of ARMOR_CLASSES) {
      expect(armorPreset(cls, { ...data, vests: [], plates: [] })).toBeNull();
    }
  });
});

describe("withVest", () => {
  it("keeps the plate when the new vest takes it", () => {
    expect(withVest({ vestId: AVS, plateId: ESAPI_4 }, ZHUK_6B43, data)).toEqual({
      vestId: ZHUK_6B43,
      plateId: ESAPI_4,
    });
  });

  it("drops a plate the new vest can't take, and plates a vest with nothing else", () => {
    expect(withVest({ vestId: AVS, plateId: ESAPI_4 }, PACA, data)).toEqual({
      vestId: PACA,
      plateId: null,
    });
    const rig = withVest({ vestId: PACA, plateId: null }, HEXGRID, data);
    expect(rig).toEqual({ vestId: HEXGRID, plateId: ESAPI_4 });
  });
});

describe("targetOf", () => {
  it("puts the plate in front of the vest, both worn to the same condition", () => {
    expect(targetOf({ vestId: AVS, plateId: ELAPHROS }, data, 0.5)).toEqual({
      plate: {
        armorClass: 4,
        maxDurability: 45,
        currentDurability: 22.5,
        materialDestructibility: data.plates.find((p) => p.id === ELAPHROS)!.layer.destructibility,
        bluntThroughput: data.plates.find((p) => p.id === ELAPHROS)!.layer.bluntThroughput,
      },
      soft: expect.objectContaining({ armorClass: 3, currentDurability: 21 }) as unknown,
    });
  });

  it("handles a vest alone, a plate alone and no armor", () => {
    const vest = targetOf({ vestId: PACA, plateId: null }, data, 1);
    expect([vest.plate, vest.soft?.armorClass]).toEqual([null, 2]);
    const rig = targetOf({ vestId: HEXGRID, plateId: ESAPI_4 }, data, 1);
    expect([rig.plate?.armorClass, rig.soft]).toEqual([6, null]);
    expect(targetOf(null, data, 1)).toEqual({ plate: null, soft: null });
  });

  it("leaves out armor that is not in the data", () => {
    expect(targetOf({ vestId: "gone", plateId: "gone" }, data, 1)).toEqual({
      plate: null,
      soft: null,
    });
  });
});
