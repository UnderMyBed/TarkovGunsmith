import { describe, expect, it } from "vitest";
import { anyOf, readBosses } from "./bosses.js";
import { projector } from "./project.js";
import type { RawBoss } from "./read.js";

const here = { x: 0, y: 0, z: 0 };
const group = (over: Partial<RawBoss> = {}): RawBoss => ({
  mob: "Raider",
  spawnChance: 0.5,
  spawnTime: -1,
  spawnTrigger: null,
  spawnLocations: [],
  ...over,
});
const bosses = (groups: readonly RawBoss[], slug = "customs") =>
  readBosses({ slug, groups, minutes: 50, mobName: (id) => id, project: projector(slug) });

describe("readBosses", () => {
  it("combines the chances of groups with one name", () => {
    expect(anyOf([0.5, 0.5])).toBe(75);
    expect(anyOf([])).toBe(0);
    expect(bosses([group(), group({ spawnChance: 0.2 })])).toEqual([
      { name: "Raiders", chance: 60, called: null, later: false, places: [] },
    ]);
  });

  it("gives a place the chance of the groups that may be there", () => {
    const at = (chance: number, name = "Dorms") => ({ name, chance, positions: [here] });
    const [raiders] = bosses([
      group({ spawnLocations: [at(0.5), at(0.5, "Stronghold")] }),
      group({ spawnLocations: [at(1)] }),
    ]);
    // 1 - (1 - 0.25) * (1 - 0.5)
    expect(raiders!.places.map(({ name, chance }) => [name, chance])).toEqual([
      ["Dorms", 63],
      ["Stronghold", 25],
    ]);
  });

  it("keeps groups that are called apart, as the lowest and the highest chance", () => {
    const called = { spawnTrigger: "Exfiltration" };
    const where = { spawnLocations: [{ name: "Dorms", chance: 1, positions: [here] }] };
    expect(
      bosses([
        group({ ...called, spawnChance: 0.4 }),
        group({ ...called, ...where, spawnChance: 0.9, spawnTime: 9999 }),
      ]),
    ).toMatchObject([
      { chance: 0, called: [40, 90], later: false, places: [{ name: "Dorms", chance: 0 }] },
    ]);
  });

  it("says when some come later, without a chance", () => {
    // At the end of a raid of 50 minutes, and after it.
    for (const spawnTime of [3000, 5790, 9999]) {
      expect(bosses([group({ spawnTime })])).toMatchObject([
        { chance: 0, called: null, later: true },
      ]);
    }
    expect(bosses([group({ spawnTime: 2999 })])).toMatchObject([{ chance: 50, later: false }]);
  });

  it("takes soldiers of one kind together, and leaves followers out", () => {
    const names = (mobs: string[], slug?: string) =>
      bosses(
        mobs.map((mob) => group({ mob })),
        slug,
      ).map((boss) => boss.name);
    expect(names(["UNTAR Patrolman", "UNTAR Sniper", "UNTAR QRF", "Povodyr Follower"])).toEqual([
      "UNTAR soldiers",
      "UNTAR reinforcements",
    ]);
    expect(names(["Black\nDivision", "Black Div."])).toEqual(["Black Division"]);
    expect(names(["Knight"])).toEqual(["Knight and the Goons"]);
    expect(names(["Knight"], "icebreaker")).toEqual(["Knight"]);
  });

  it("leaves out a place that is anywhere, and the name of one that is internal", () => {
    const at = (name: string) => ({ name, chance: 1, positions: [here] });
    const [raiders] = bosses([
      group({
        spawnLocations: [
          ...["Any scav spawn", "Dorms", "Concordia_1", "RedHouse", "Pmc4"].map(at),
          { name: "Nowhere", chance: 1, positions: [] },
        ],
      }),
    ]);
    expect(raiders!.places.map((place) => place.name)).toEqual(["Dorms", null, null, null]);
  });

  it("leaves out the name of a place that is the boss's own", () => {
    const at = (name: string) => ({ name, chance: 1, positions: [here] });
    const placesOf = (mob: string, name: string) =>
      bosses([group({ mob, spawnLocations: [at(name), at("Dorms")] })])[0]!.places;
    expect(placesOf("Tagilla", "Tagilla").map(({ name }) => name)).toEqual([null, "Dorms"]);
    expect(placesOf("Raider", "Raider").map(({ name }) => name)).toEqual([null, "Dorms"]);
  });

  it("marks the position nearest a place's middle", () => {
    const positions = [0, 40, 100].map((x) => ({ x, y: 0, z: 0 }));
    const [raiders] = bosses([
      group({ spawnLocations: [{ name: "Dorms", chance: 1, positions }] }),
    ]);
    expect(raiders!.places[0]).toMatchObject(projector("customs").spot(positions[1]!));
  });
});
