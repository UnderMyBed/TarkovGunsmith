import { describe, expect, it } from "vitest";
import { fixtureAmmoData } from "../__test-utils__/fixture-snapshot.js";
import { SnapshotVersionError } from "../snapshot/load.js";
import { parseAmmoData } from "./load.js";

describe("parseAmmoData", () => {
  it("accepts generated ammo data as served", async () => {
    const data = await fixtureAmmoData();
    expect(parseAmmoData(JSON.parse(JSON.stringify(data)))).toEqual(data);
  });

  it("refuses ammo data of another version with the reload message", async () => {
    const data = await fixtureAmmoData();
    const run = () => parseAmmoData({ ...data, schema: 999 });
    expect(run).toThrow(SnapshotVersionError);
    expect(run).toThrow("Game data was updated. Reload the page.");
  });

  it("refuses anything that is not ammo data", async () => {
    const data = await fixtureAmmoData();
    expect(() => parseAmmoData("<!doctype html>")).toThrow(/ammo\.json is not a JSON object/);
    expect(() => parseAmmoData({ ...data, source: "elsewhere" })).toThrow(/unknown source/);
    for (const key of ["rounds", "vests", "plates", "guns"]) {
      expect(() => parseAmmoData({ ...data, [key]: {} })).toThrow(`ammo.json has no ${key} list`);
    }
  });
});
