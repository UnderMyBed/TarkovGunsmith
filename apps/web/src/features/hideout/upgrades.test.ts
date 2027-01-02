import { describe, expect, it } from "vitest";
import type { HideoutStation } from "@tarkov/data";
import { profileAt } from "../../test/ammo.js";
import { hideoutBook, upgradeName } from "./book.js";
import { hideoutPlayer } from "./player.js";
import { goalChoices, levelChoices, levelText, scopeCounts, wayText } from "./stations.js";
import { BOOK, counts, DATA, DESIGN_LEVELS, logOf, see, upgrade } from "./testing.js";
import {
  buildSeconds,
  missingLevels,
  missingTraders,
  pathTo,
  scopeOf,
  scopeUpgrades,
  upgradeState,
} from "./upgrades.js";

const names = (upgrades: Parameters<typeof upgradeName>[0][]) => upgrades.map(upgradeName);
const start = see({ log: logOf() });

/** The data with one station changed. */
const withStation = (slug: string, change: (station: HideoutStation) => HideoutStation) =>
  hideoutBook({
    ...DATA,
    stations: DATA.stations.map((one) => (one.slug === slug ? change(one) : one)),
  });

describe("what an upgrade waits for", () => {
  it("is done, locked, missing items or ready", () => {
    const states = ["Vents 2", "Generator 3", "Lavatory 3", "Rest Space 3", "Defective Wall 4"];
    expect(states.map((name) => upgradeState(see(), upgrade(name)))).toEqual([
      "done",
      "locked",
      "missing",
      "ready",
      "ready",
    ]);
  });

  it("is ready without items when it takes none", () => {
    const view = see({ log: logOf({ ...DESIGN_LEVELS, "defective-wall": 1 }) });
    expect(upgradeState(view, upgrade("Defective Wall 2"))).toBe("ready");
  });

  it("needs the level before it as well as other stations", () => {
    expect(names(missingLevels(start, upgrade("Generator 2")))).toEqual([
      "Generator 1",
      "Security 1",
      "Vents 1",
    ]);
  });

  it("waits for a trader, whom no profile or a better one has", () => {
    const heating = upgrade("Heating 3");
    const at = (gate: Parameters<typeof see>[0]) => missingTraders(see(gate), heating);
    expect(at({ gate: profileAt(2, { ragman: 1 }) })).toEqual([{ trader: "ragman", level: 2 }]);
    expect(at({ gate: profileAt(1, { ragman: 2 }) })).toEqual([]);
    expect(at({ gate: null })).toEqual([]);
  });

  it("does not wait for a trader a profile has no level for, or for what the data lacks", () => {
    const book = withStation("gym", (gym) => ({
      ...gym,
      levels: gym.levels.map((level) => ({
        ...level,
        traders: [{ trader: "ref", level: 2 }],
        stations: [{ station: "sauna", level: 1 }],
      })),
    }));
    expect(upgradeState(see({ book }), upgrade("Gym 1", book))).toBe("missing");
  });
});

describe("the way to an upgrade", () => {
  it("is 11 upgrades and 217 hours to Bitcoin Farm 3 for the design's player", () => {
    const goal = upgrade("Bitcoin Farm 3");
    const path = pathTo(see(), goal);
    expect(path).toHaveLength(11);
    expect(path.at(-1)).toBe(goal);
    expect(buildSeconds(see(), goal)).toBe(217 * 3_600);
    expect(wayText(see(), goal)).toBe(
      "Bitcoin Farm 3 takes 11 upgrades, and you can work on 4 now, if your skills allow. Build time alone is at least 9 days 1 h.",
    );
  });

  it("has everything before what needs it", () => {
    for (const goal of BOOK.upgrades.values()) {
      const path = pathTo(start, goal);
      path.forEach((one, at) =>
        expect(missingLevels(start, one).every((need) => path.indexOf(need) < at)).toBe(true),
      );
    }
  });

  it("is empty once it is built", () => {
    expect(pathTo(see(), upgrade("Vents 2"))).toEqual([]);
    expect(buildSeconds(see(), upgrade("Vents 2"))).toBe(0);
  });

  it("ends when stations need each other", () => {
    const book = withStation("vents", (vents) => ({
      ...vents,
      levels: vents.levels.map((level) => ({
        ...level,
        stations: [{ station: "generator", level: 3 }],
      })),
    }));
    const player = see({ book, log: logOf() });
    expect(pathTo(player, upgrade("Generator 3", book)).length).toBeLessThan(20);
    expect(buildSeconds(player, upgrade("Generator 3", book))).toBeGreaterThan(0);
  });

  it("says so when it is one step, when none can be worked on, and when nothing takes time", () => {
    expect(wayText(see(), upgrade("Workbench 3"))).toBe(
      "Workbench 3 takes 1 upgrade, and you can work on it now. Build time alone is at least 11 hours.",
    );
    const noRagman = see({ gate: profileAt(1) });
    expect(wayText(noRagman, upgrade("Heating 3"))).toContain("you can work on none of them now");
    expect(wayText(start, upgrade("Generator 1"))).toBe(
      "Generator 1 takes 2 upgrades, and you can work on 1 now. There is no build time.",
    );
  });
});

describe("the scope", () => {
  it("holds 12 next upgrades and 39 in all for the design's player", () => {
    expect(scopeCounts(see())).toEqual({ next: 12, all: 39 });
    expect(goalChoices(see())).toHaveLength(39);
    expect(goalChoices(see())).toContainEqual({
      value: "bitcoin-farm 3",
      label: "Bitcoin Farm 3, 11 upgrades",
    });
  });

  it("never counts the event's station", () => {
    for (const scope of ["next", "all"] as const) {
      expect(names(scopeUpgrades(see(), scope))).not.toContain("Christmas Tree 1");
    }
  });

  it("goes back to the next upgrades when the goal is built, gone or the event's", () => {
    const scope = (value: string) => scopeOf(see(), value);
    expect(scope("bitcoin-farm 3")).toBe(upgrade("Bitcoin Farm 3"));
    expect(scope("all")).toBe("all");
    for (const value of ["vents 2", "sauna 1", "", "christmas-tree 1"]) {
      expect(scope(value)).toBe("next");
    }
  });
});

describe("a station's level", () => {
  it("starts at 1 for the stash, and ends at the last one there is", () => {
    const stash = BOOK.stations.get("stash")!;
    const library = BOOK.stations.get("library")!;
    expect([levelChoices(stash), levelChoices(library)]).toEqual([
      [1, 2, 3, 4],
      [0, 1],
    ]);
    const player = hideoutPlayer({ book: BOOK, log: logOf({ library: 7, sauna: 2 }), gate: null });
    expect(levelText(player, stash)).toBe("Level 1 of 4");
    expect(levelText(player, library)).toBe("Finished");
    expect(levelText(player, BOOK.stations.get("gym")!)).toBe("Not built");
    expect(player.levels.has("sauna")).toBe(false);
  });
});

it("adds up an item a level lists twice", () => {
  const [need] = upgrade("Vents 1", BOOK).items;
  expect(need).toBeUndefined();
  const book = withStation("gym", (gym) => ({
    ...gym,
    levels: gym.levels.map((level) => ({ ...level, items: [...level.items, ...level.items] })),
  }));
  const gym = upgrade("Gym 1", book);
  expect(gym.items).toHaveLength(7);
  const log = logOf(
    { ...DESIGN_LEVELS, "defective-wall": 6 },
    counts("2 Toolset*", "2 Electric drill*", "2 Metal cutting scissors*", "10 Screw nuts"),
  );
  expect(upgradeState(see({ book, log }), gym)).toBe("missing");
});
