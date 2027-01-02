import { describe, expect, it } from "vitest";
import { STATIONS, station } from "../__test-utils__/hideout-stations.js";
import type { HideoutStation } from "../hideout-data/types.js";
import { lowerStation, possibleLevels, raiseStation, stationLevel } from "./levels.js";

type Levels = Readonly<Record<string, number>>;
const raise = (levels: Levels, slug: string, level: number) =>
  raiseStation(STATIONS, levels, slug, level);
const lower = (levels: Levels, slug: string, level: number) =>
  lowerStation(STATIONS, levels, slug, level);
const bySlug = new Map(STATIONS.map((s) => [s.slug, s]));

/** Every station level that stands without something it needs. */
const impossible = (levels: Levels, stations = STATIONS) =>
  stations.flatMap((s) =>
    s.levels
      .slice(0, stationLevel(s, levels))
      .flatMap((l) => l.stations)
      .filter(({ station: other, level }) => {
        const need = stations.find((x) => x.slug === other);
        return need !== undefined && stationLevel(need, levels) < level;
      })
      .map((need) => `${s.slug} needs ${need.station} ${need.level}`),
  );

describe("stationLevel", () => {
  const read = (slug: string, levels: Levels) => stationLevel(bySlug.get(slug)!, levels);

  it("is 0 for a station not built, and 1 for the stash", () => {
    expect(read("generator", {})).toBe(0);
    expect(read("stash", {})).toBe(1);
    expect(read("stash", { stash: 3 })).toBe(3);
  });

  it("reads a level above the last as the last", () => {
    expect(read("library", { library: 4 })).toBe(1);
  });
});

describe("raiseStation", () => {
  it("raises what the level needs, in station order", () => {
    // Intelligence Center 1 needs Security, Vents, Generator and Workbench 1.
    expect(raise({ vents: 2 }, "intelligence-center", 1)).toEqual({
      levels: { vents: 2, "intelligence-center": 1, generator: 1, workbench: 1, security: 1 },
      changed: ["generator", "workbench", "security"],
    });
  });

  it("raises what every level on the way needs, and what those need", () => {
    const { levels, changed } = raise({}, "bitcoin-farm", 3);
    expect(impossible(levels)).toEqual([]);
    expect(levels).toMatchObject({ "bitcoin-farm": 3, "solar-power": 1, generator: 3, stash: 2 });
    expect(changed).toEqual(STATIONS.map((s) => s.slug).filter((s) => changed.includes(s)));
    expect(changed).toContain("stash");
    expect(changed).not.toContain("bitcoin-farm");
  });

  it("never lowers anything, and mends what the level it has still needs", () => {
    expect(raise({ generator: 3, security: 3, vents: 3 }, "generator", 1)).toEqual({
      levels: { generator: 3, security: 3, vents: 3 },
      changed: [],
    });
    expect(raise({ library: 1 }, "library", 1).changed).toEqual([
      "generator",
      "vents",
      "security",
      "rest-space",
    ]);
  });

  it("stops at the last level, and leaves a stored level above it alone", () => {
    expect(raise({}, "security", 9).levels).toMatchObject({ security: 3, illumination: 3 });
    expect(raise({ heating: 7 }, "heating", 1).levels).toMatchObject({ heating: 7 });
  });

  it("says nothing of a stash that is already at 1", () => {
    const stations = [station("a", "a", "A", [{ stash: 1 }]), bySlug.get("stash")!];
    expect(raiseStation(stations, {}, "a", 1)).toEqual({ levels: { a: 1 }, changed: [] });
  });
});

describe("lowerStation", () => {
  it("lowers what needs it, and what needs those, no further than it has to", () => {
    const { levels } = raise({}, "bitcoin-farm", 3);
    const down = lower(levels, "solar-power", 0);
    expect(down.changed).toEqual(["bitcoin-farm"]);
    expect(down.levels).toEqual({ ...levels, "solar-power": undefined, "bitcoin-farm": 2 });
    expect("solar-power" in down.levels).toBe(false);

    const wall = lower(raise({}, "gear-rack", 3).levels, "defective-wall", 5);
    expect(wall.changed).toEqual(["hall-of-fame", "gear-rack"]);
    expect(wall.levels["hall-of-fame"]).toBeUndefined();
    expect(impossible(wall.levels)).toEqual([]);
  });

  it("keeps the stash at 1 or more", () => {
    expect(lower({ stash: 2, vents: 1 }, "stash", 0)).toEqual({
      levels: { stash: 1, vents: 1 },
      changed: [],
    });
    // Stash 2 needs Vents 1.
    expect(lower({ stash: 2, vents: 1 }, "vents", 0)).toEqual({
      levels: { stash: 1 },
      changed: ["stash"],
    });
  });

  it("never raises anything", () => {
    expect(lower({ vents: 1 }, "vents", 3)).toEqual({ levels: { vents: 1 }, changed: [] });
  });

  it("lowers only for what was lowered", () => {
    // The library is missing its Rest Space, which has nothing to do with the vents.
    expect(lower({ library: 1, vents: 2 }, "vents", 1).changed).toEqual([]);
  });

  it("counts a stored level above the last as the last", () => {
    expect(lower({ heating: 7 }, "heating", 2).levels).toEqual({ heating: 2 });
    expect(lower({ heating: 7 }, "heating", 3).levels).toEqual({ heating: 7 });
  });
});

describe("possibleLevels", () => {
  it("raises what stored levels need, and what that needs", () => {
    expect(possibleLevels(STATIONS, { vents: 3 })).toEqual({ vents: 3, generator: 1, security: 1 });
    expect(possibleLevels(STATIONS, { generator: 3 })).toMatchObject({ security: 3, vents: 3 });
  });

  it("leaves what is stored of a station as it is when nothing needs more", () => {
    expect(possibleLevels(STATIONS, { vents: 99, gone: 7 })).toEqual({
      vents: 99,
      gone: 7,
      generator: 1,
      security: 1,
    });
    const fine = { generator: 1, security: 1, vents: 2 };
    expect(possibleLevels(STATIONS, fine)).toEqual(fine);
    expect(possibleLevels(STATIONS, {})).toEqual({});
  });
});

describe("both", () => {
  it.each([raiseStation, lowerStation])("keep what the data lacks: %o", (change) => {
    const levels = { "a-new-station": 2, generator: 1, security: 1 };
    expect(change(STATIONS, levels, "a-new-station", 1)).toEqual({ levels, changed: [] });
    expect(change([], levels, "generator", 0)).toEqual({ levels, changed: [] });
    expect(change(STATIONS, levels, "vents", 1).levels).toMatchObject(levels);
    const odd: readonly HideoutStation[] = [station("x", "x", "X", [{ gone: 2 }, { gone: 2 }])];
    expect(change(odd, { x: 1 }, "x", 1)).toEqual({ levels: { x: 1 }, changed: [] });
  });

  it("do not change what they are given", () => {
    const levels = Object.freeze({ vents: 1, stash: 2 });
    raise(levels, "library", 1);
    lower(levels, "vents", 0);
    expect(levels).toEqual({ vents: 1, stash: 2 });
  });

  it("end when stations need each other", () => {
    const ring = [
      station("a", "a", "A", [{ b: 1 }, { b: 2, a: 2 }]),
      station("b", "b", "B", [{ a: 1 }, { a: 2 }]),
    ];
    const up = raiseStation(ring, {}, "a", 2);
    expect(up).toEqual({ levels: { a: 2, b: 2 }, changed: ["b"] });
    expect(lowerStation(ring, up.levels, "a", 1)).toEqual({
      levels: { a: 1, b: 1 },
      changed: ["b"],
    });
    expect(lowerStation(ring, up.levels, "b", 0)).toEqual({ levels: {}, changed: ["a"] });
  });

  it("leave only levels the game allows, whatever is done in any order", () => {
    // A fixed sequence: the same failure every run.
    let seed = 20261230;
    const below = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    let levels: Levels = {};
    for (let i = 0; i < 2000; i++) {
      const s = STATIONS[below(STATIONS.length)]!;
      const level = below(s.levels.length + 1);
      const before = levels;
      const change = below(2) === 0 ? raiseStation : lowerStation;
      const next = change(STATIONS, levels, s.slug, level);
      levels = next.levels;
      expect(impossible(levels)).toEqual([]);
      expect(next.changed).toEqual(
        STATIONS.filter((x) => x !== s && stationLevel(x, before) !== stationLevel(x, levels)).map(
          (x) => x.slug,
        ),
      );
    }
  });
});
