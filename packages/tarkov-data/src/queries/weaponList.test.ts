import { describe, expect, it } from "vitest";
import { isBuildableWeapon, weaponClassOf } from "./weaponList.js";
import { fixtureWeaponList } from "../__test-utils__/fixture-snapshot.js";

describe("the Builder weapon list", () => {
  it("returns guns with caliber, ergonomics and recoil", async () => {
    const list = await fixtureWeaponList();
    expect(list.length).toBeGreaterThan(0);
    for (const w of list) {
      expect(w.properties.propertiesType).toBe("ItemPropertiesWeapon");
      expect(typeof w.properties.caliber).toBe("string");
      expect(typeof w.properties.ergonomics).toBe("number");
      expect(typeof w.properties.recoilVertical).toBe("number");
    }
  });

  it("populates buyFor with resolved vendors", async () => {
    const list = await fixtureWeaponList();
    for (const w of list) {
      expect(Array.isArray(w.buyFor)).toBe(true);
      for (const entry of w.buyFor) expect(entry.vendor.normalizedName).not.toBe("");
    }
  });

  it("resolves translated names", async () => {
    const list = await fixtureWeaponList();
    for (const w of list) expect(w.name).not.toMatch(/ Name$/);
  });

  it("drops the SP-81 signal pistol and RSP-30 cartridges, which upstream types as weapons", async () => {
    const ids = (await fixtureWeaponList()).map((w) => w.id);
    expect(ids).not.toContain("620109578d82e67e7911abf2"); // ZiD SP-81 26x75 signal pistol
    expect(ids).not.toContain("62178c4d4ecf221597654e3d"); // RSP-30 reactive signal cartridge (Red)
    expect(ids).toEqual(
      expect.arrayContaining(["5447a9cd4bdc2dbd208b4567", "5448bd6b4bdc2dfc2f8b4569"]),
    );
  });

  it("decides buildability by the specialSlot type flag", () => {
    expect(isBuildableWeapon({ types: ["gun", "noFlea", "specialSlot"] })).toBe(false);
    expect(isBuildableWeapon({ types: ["gun", "wearable"] })).toBe(true);
  });
});

describe("weaponClassOf", () => {
  it("reads the class from the categories, the item's own first", async () => {
    const list = await fixtureWeaponList();
    expect(list.find((w) => w.id === "5447a9cd4bdc2dbd208b4567")!.class).toBe("assault-rifle");
    expect(list.find((w) => w.id === "5448bd6b4bdc2dfc2f8b4569")!.class).toBe("pistol");
    // An LMG's own category is under "machinegun"; a revolver shotgun's is under "revolver".
    expect(weaponClassOf(["6ae86460b0675a875c08632d", "5447bed64bdc2d97278b4568"])).toBe(
      "machine-gun",
    );
    expect(weaponClassOf(["6ae8645fe91febd4b008632a", "617f1ef5e8b54b0998387733"])).toBe("shotgun");
  });

  it("calls anything it does not know other", () => {
    expect(weaponClassOf(["5422acb9af1c889c16000029"])).toBe("other");
    expect(weaponClassOf(undefined)).toBe("other");
  });
});
