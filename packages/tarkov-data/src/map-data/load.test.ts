import { describe, expect, it } from "vitest";
import { fixtureMapData } from "../__test-utils__/fixture-snapshot.js";
import { SnapshotVersionError } from "../snapshot/load.js";
import { parseMapData } from "./load.js";
import { packMapData, unpackMapData } from "./packed.js";

const served = async () =>
  JSON.parse(JSON.stringify(packMapData(await fixtureMapData()))) as Record<string, unknown>;

describe("parseMapData", () => {
  it("gives back exactly what was generated, from a much smaller file", async () => {
    const data = await fixtureMapData();
    const file = await served();
    expect(parseMapData(file)).toEqual(data);
    expect(JSON.stringify(file).length).toBeLessThan(JSON.stringify(data).length * 0.4);
  });

  it("keeps a mode that differs from PvP in every way", async () => {
    const data = await fixtureMapData();
    const map = data.maps.find(({ slug }) => slug === "factory")!;
    const empty = { access: [], exits: [], bosses: [], nightBosses: null, locks: [] };
    const extra = {
      ...map.modes.pvp,
      access: ["A key"],
      exits: [...map.modes.pvp.exits].reverse(),
    };
    const changed = {
      ...data,
      maps: [{ ...map, modes: { ...map.modes, pve: empty, season: extra } }],
    };
    const only = { ...changed, places: {} };
    expect(unpackMapData(packMapData(only))).toEqual(only);
    const none = { ...only, maps: [{ ...map, modes: { pvp: empty, pve: extra, season: empty } }] };
    expect(unpackMapData(packMapData(none))).toEqual(none);
  });

  it("does not write a place on a map the data lacks", async () => {
    const data = await fixtureMapData();
    const places = { step: [{ map: "gone", u: 0, v: 0, floor: 0 }] };
    expect(() => packMapData({ ...data, places })).toThrow("step step is on gone");
  });

  it("refuses map data of another version with the reload message", async () => {
    const file = await served();
    const run = () => parseMapData({ ...file, schema: 999 });
    expect(run).toThrow(SnapshotVersionError);
    expect(run).toThrow("Game data was updated. Reload the page.");
  });

  it("refuses anything that is not map data", async () => {
    const file = await served();
    expect(() => parseMapData("<!doctype html>")).toThrow(/maps\.json is not a JSON object/);
    for (const key of ["gameModes", "maps", "keys"]) {
      expect(() => parseMapData({ ...file, [key]: {} })).toThrow(`maps.json has no ${key} list`);
    }
    expect(() => parseMapData({ ...file, places: [] })).toThrow("maps.json has no places map");
    expect(() => parseMapData({ ...file, keys: [] })).toThrow(/no key at position/);
    expect(() => parseMapData({ ...file, maps: [] })).toThrow(/no map at position/);
  });
});
