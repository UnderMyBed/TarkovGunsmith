import { describe, expect, it } from "vitest";
import {
  fixtureAmmoData,
  fixtureHideoutData,
  fixtureMapData,
  fixtureQuestData,
  fixtureSiteData,
  fixtureSnapshot,
} from "../__test-utils__/fixture-snapshot.js";
import { SnapshotVersionError } from "../snapshot/load.js";
import { buildSiteData } from "./generate.js";
import { parseSiteData } from "./load.js";

const files = async () => ({
  snapshot: (await fixtureSnapshot()).snapshot,
  ammo: await fixtureAmmoData(),
  quests: await fixtureQuestData(),
  hideout: await fixtureHideoutData(),
  maps: await fixtureMapData(),
});

describe("buildSiteData", () => {
  it("counts what the other files hold, and dates itself as they are", async () => {
    const from = await files();
    const site = buildSiteData(from, (_, name) => name);
    expect(site.counts).toEqual({
      guns: from.snapshot.weapons.length,
      rounds: from.ammo.rounds.length,
      quests: from.quests.quests.length,
      stations: from.hideout.stations.length,
      maps: from.maps.maps.length,
    });
    expect(site).toMatchObject({ source: "fixtures", dataAsOf: from.snapshot.dataAsOf });
  });

  it("names every map, in name order, with the short names it is told", async () => {
    const from = await files();
    const site = buildSiteData(from, (slug, name) => (slug === "the-lab" ? "Lab" : name));
    const names = site.maps.map(({ name }) => name);
    expect(names).toHaveLength(from.maps.maps.length);
    expect(names).toEqual([...names].sort());
    expect(site.maps).toContainEqual({ slug: "the-lab", name: "The Lab", shortName: "Lab" });
    expect(site.maps).toContainEqual({ slug: "woods", name: "Woods", shortName: "Woods" });
  });
});

describe("parseSiteData", () => {
  const served = async () =>
    JSON.parse(JSON.stringify(await fixtureSiteData())) as Record<string, unknown>;

  it("gives back what was generated", async () => {
    expect(parseSiteData(await served())).toEqual(await fixtureSiteData());
  });

  it("refuses another version with the reload message", async () => {
    const file = await served();
    expect(() => parseSiteData({ ...file, schema: 999 })).toThrow(SnapshotVersionError);
  });

  it("refuses anything that is not site data", async () => {
    const file = await served();
    expect(() => parseSiteData("<!doctype html>")).toThrow("site.json is not a JSON object");
    for (const counts of [null, 3, []]) {
      expect(() => parseSiteData({ ...file, counts })).toThrow("site.json has no counts map");
    }
    expect(() => parseSiteData({ ...file, maps: {} })).toThrow("site.json has no maps list");
  });
});
