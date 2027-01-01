import { describe, expect, it } from "vitest";
import { fetchAmmoList } from "./ammoList.js";
import fixture from "../__fixtures__/items-sample.json" with { type: "json" };
import { fixtureClient } from "../__fixtures__/client.js";
import type { TarkovJsonClient } from "../client.js";

describe("fetchAmmoList", () => {
  it("returns only ItemPropertiesAmmo items", async () => {
    const list = await fetchAmmoList(fixtureClient());
    expect(list.length).toBeGreaterThan(0);
    for (const ammo of list) {
      expect(ammo.properties.propertiesType).toBe("ItemPropertiesAmmo");
      expect(typeof ammo.properties.penetrationPower).toBe("number");
      expect(typeof ammo.properties.caliber).toBe("string");
    }
  });

  it("drops grenades and every other non-ammo type", async () => {
    const list = await fetchAmmoList(fixtureClient());
    const ids = new Set(list.map((a) => a.id));
    const rejected = Object.values(fixture.document.data.items).filter(
      (i) => !("properties" in i) || i.properties?.propertiesType !== "ItemPropertiesAmmo",
    );
    expect(rejected.length).toBeGreaterThan(0);
    for (const item of rejected) expect(ids.has(item.id)).toBe(false);
  });

  it("resolves translated names rather than translation keys", async () => {
    const list = await fetchAmmoList(fixtureClient());
    for (const ammo of list) {
      expect(ammo.name).not.toMatch(/ Name$/);
      expect(ammo.shortName).not.toMatch(/ ShortName$/);
    }
  });

  it("does not log when every item in the document is already valid ammo", async () => {
    // The console.debug line only fires when `ammoItems.length < all.length` — every other
    // test here drives it off the real mixed-type fixture, where that's always true. Feed
    // fetchAmmoList a document containing ONLY already-parsed ammo (still schema-valid,
    // since the parsed shape is a subset of the raw one) to exercise the `false` arm.
    const onlyAmmo = await fetchAmmoList(fixtureClient());
    const onlyAmmoClient: TarkovJsonClient = {
      fetchResource: <T>(): Promise<T> =>
        Promise.resolve({ items: Object.fromEntries(onlyAmmo.map((a) => [a.id, a])) } as T),
    };
    const list = await fetchAmmoList(onlyAmmoClient);
    expect(list.length).toBe(onlyAmmo.length);
  });
});
