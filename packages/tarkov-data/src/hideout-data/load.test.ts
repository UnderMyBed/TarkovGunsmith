import { describe, expect, it } from "vitest";
import { fixtureHideoutData } from "../__test-utils__/fixture-snapshot.js";
import { SnapshotVersionError } from "../snapshot/load.js";
import { parseHideoutData } from "./load.js";
import { packHideoutData, unpackHideoutData } from "./packed.js";

const served = async () =>
  JSON.parse(JSON.stringify(packHideoutData(await fixtureHideoutData()))) as Record<
    string,
    unknown
  >;

describe("parseHideoutData", () => {
  it("gives back exactly what was generated, from a smaller file", async () => {
    const data = await fixtureHideoutData();
    const file = await served();
    expect(parseHideoutData(file)).toEqual(data);
    expect(JSON.stringify(file).length).toBeLessThan(JSON.stringify(data).length * 0.7);
  });

  it("keeps an item that differs from the usual in every way", async () => {
    const data = await fixtureHideoutData();
    const [id, item] = Object.entries(data.items)[0]!;
    const odd = { ...item, shortName: item.name, wiki: "https://elsewhere.example/x" };
    for (const change of [odd, { ...odd, wiki: "", fleaLevel: null, sell: null, offers: [] }]) {
      const changed = { ...data, items: { ...data.items, [id]: change } };
      expect(unpackHideoutData(packHideoutData(changed))).toEqual(changed);
    }
  });

  it("does not write an item the data lacks", async () => {
    const data = await fixtureHideoutData();
    const crafts = [{ ...data.crafts[0]!, makes: { item: "gone", count: 1 } }];
    expect(() => packHideoutData({ ...data, crafts })).toThrow(
      "the hideout names item gone, which has no name",
    );
  });

  it("refuses hideout data of another version with the reload message", async () => {
    const file = await served();
    const run = () => parseHideoutData({ ...file, schema: 999 });
    expect(run).toThrow(SnapshotVersionError);
    expect(run).toThrow("Game data was updated. Reload the page.");
  });

  it("refuses anything that is not hideout data", async () => {
    const file = await served();
    expect(() => parseHideoutData("<!doctype html>")).toThrow(/hideout\.json is not a JSON object/);
    for (const key of ["stations", "crafts", "items"]) {
      expect(() => parseHideoutData({ ...file, [key]: {} })).toThrow(
        `hideout.json has no ${key} list`,
      );
    }
    for (const key of ["traders", "quests"]) {
      expect(() => parseHideoutData({ ...file, [key]: [] })).toThrow(
        `hideout.json has no ${key} map`,
      );
    }
    expect(() => parseHideoutData({ ...file, items: [] })).toThrow(/no item at position/);
  });
});
