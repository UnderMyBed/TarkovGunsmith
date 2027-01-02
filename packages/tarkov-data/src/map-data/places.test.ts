import { describe, expect, it } from "vitest";
import { projector } from "./project.js";
import { readPlaces } from "./places.js";

const slugs = new Map(
  [
    ...["customs", "factory", "night-factory", "ground-zero", "ground-zero-21"],
    ...["ground-zero-tutorial", "the-lab", "the-lab-dark"],
  ].map((slug) => [slug, slug]),
);
const at = (x: number, z = 0, y = 0) => ({ x, y, z });
function places(objectives: unknown) {
  const problems: string[] = [];
  const found = readPlaces({ quest: { objectives } }, slugs, (line) => problems.push(line));
  return { found, problems };
}

describe("readPlaces", () => {
  it("takes zones and possible locations, and nothing of a step without either", () => {
    const { found, problems } = places([
      { id: "one", zones: [{ map: "customs", position: at(0) }] },
      { id: "two", possibleLocations: [{ map: "customs", positions: [at(0), at(200)] }] },
      { id: "three" },
    ]);
    expect(problems).toEqual([]);
    const { spot } = projector("customs");
    expect(found).toEqual({
      one: [{ map: "customs", ...spot(at(0)) }],
      two: [at(0), at(200)].map((position) => ({ map: "customs", ...spot(position) })),
    });
  });

  it("takes spots within 14 m as one, in every direction and per map", () => {
    const zones = [
      { map: "customs", position: at(0) },
      { map: "customs", position: at(13.9) },
      { map: "customs", position: at(14) },
      { map: "customs", position: at(0, 0, 20) },
      { map: "factory", position: at(0) },
    ];
    expect(places([{ id: "one", zones }]).found["one"]!.map(({ map }) => map)).toEqual([
      "customs",
      "customs",
      "customs",
      "factory",
    ]);
  });

  it("leaves out the versions that repeat a map", () => {
    const mapsOf = (slug: string) =>
      places([{ id: "one", zones: [{ map: slug, position: at(0) }] }]).found["one"]?.map(
        ({ map }) => map,
      );
    for (const slug of ["night-factory", "ground-zero", "ground-zero-tutorial", "the-lab-dark"]) {
      expect(mapsOf(slug)).toBeUndefined();
    }
    expect(mapsOf("ground-zero-21")).toEqual(["ground-zero"]);
  });

  it("reports a map nobody knows, and a record it can't read", () => {
    expect(places([{ id: "one", zones: [{ map: "gone", position: at(0) }] }]).problems).toEqual([
      "tasks/quest: objectives[0]: map gone is not in the maps document",
    ]);
    expect(places([{ id: "one", zones: [{ map: "customs" }] }]).problems).toHaveLength(1);
    expect(places(undefined).problems).toEqual(["tasks/quest: expected an objectives list"]);
    const problems: string[] = [];
    readPlaces({ quest: null }, slugs, (line) => problems.push(line));
    expect(problems).toEqual(["tasks/quest: expected an objectives list"]);
  });
});
