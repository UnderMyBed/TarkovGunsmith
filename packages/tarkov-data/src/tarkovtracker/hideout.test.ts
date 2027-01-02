import { describe, expect, it } from "vitest";
import { STATIONS } from "../__test-utils__/hideout-stations.js";
import type { HideoutNeed, HideoutStation } from "../hideout-data/types.js";
import { EMPTY_HIDEOUT_LOG, itemKey, type HideoutLog } from "../hideout-log/log.js";
import { hasHideout, mapHideout, mergeHideout } from "./hideout.js";
import { RawProgressionSchema, type RawProgression } from "./types.js";
import envelope from "./__fixtures__/raw-progression.json" with { type: "json" };

const GENERATOR = "5d3b396e33c48f02b81cd9f3";
const VENTS = "5d473c1e081959000e530190";
const STASH = "5d484fc0654e76006657e0ab";
const SPARK_PLUG = "590a3c0a86f774385a33c450";
const MOTOR = "5d1b2fa286f77425227d1674";
const WIRES = "5c06779c86f77426e00dd782";

const need = (id: string, item: string, count: number, foundInRaid = false): HideoutNeed => ({
  id,
  item,
  count,
  foundInRaid,
});
/** Some of what the Generator and the Vents take, by level. */
const ITEMS: Readonly<Record<string, readonly HideoutNeed[]>> = {
  [`${GENERATOR}-1`]: [need(`${GENERATOR}-1-2`, SPARK_PLUG, 1)],
  [`${GENERATOR}-2`]: [need(`${GENERATOR}-2-3`, MOTOR, 1), need(`${GENERATOR}-2-4`, WIRES, 15)],
  [`${GENERATOR}-3`]: [
    need(`${GENERATOR}-3-3`, MOTOR, 3, true),
    need(`${GENERATOR}-3-4`, SPARK_PLUG, 16),
  ],
  [`${VENTS}-3`]: [need(`${VENTS}-3-1`, MOTOR, 4, true), need(`${VENTS}-3-2`, WIRES, 14)],
};
const stations: readonly HideoutStation[] = STATIONS.map((s) => ({
  ...s,
  levels: s.levels.map((l) => ({ ...l, items: ITEMS[l.id] ?? [] })),
}));

type Modules = RawProgression["hideoutModulesProgress"];
type Parts = RawProgression["hideoutPartsProgress"];
const built = (...ids: string[]): Modules => ids.map((id) => ({ id, complete: true }));
const merge = (mine: HideoutLog, modules: Modules, parts: Parts = []) =>
  mergeHideout(
    mine,
    mapHideout(
      {
        ...RawProgressionSchema.parse(envelope.data),
        hideoutModulesProgress: modules,
        hideoutPartsProgress: parts,
      },
      stations,
    ),
  );
const fresh = (modules: Modules, parts?: Parts) => merge(EMPTY_HIDEOUT_LOG, modules, parts);
const mine: HideoutLog = {
  version: 1,
  levels: { vents: 2, "a-station-no-data-has": 1 },
  items: { [WIRES]: 20, "an-item-no-data-has": 4 },
};

describe("the levels of an import", () => {
  it("are the highest finished ones, with everything they need", () => {
    const modules = [
      ...built(`${GENERATOR}-2`, "not-in-the-data-1"),
      { id: `${GENERATOR}-3`, complete: false },
    ];
    // Generator 2 needs Security 1 and Vents 1.
    expect(fresh(modules).levels).toEqual({ generator: 2, security: 1, vents: 1 });
  });

  it("raise the player's and never lower them", () => {
    expect(merge(mine, built(`${GENERATOR}-2`, `${VENTS}-1`))).toEqual({
      ...mine,
      levels: { ...mine.levels, generator: 2, security: 1 },
    });
  });

  it("raise what a higher level of the player's needs too", () => {
    const own = { ...mine, levels: { generator: 3 } };
    expect(merge(own, built(`${GENERATOR}-1`)).levels).toMatchObject({
      generator: 3,
      security: 3,
      vents: 3,
    });
  });

  it("raise what the player's own levels need, whatever the import has", () => {
    const own = { ...mine, levels: { vents: 99, gone: 2 }, items: { [SPARK_PLUG]: 4 } };
    const merged = merge(own, built(`${STASH}-2`), [{ id: `${GENERATOR}-1-2`, complete: true }]);
    expect(merged.levels).toEqual({ vents: 99, gone: 2, generator: 1, security: 1, stash: 2 });
    // The import didn't build Generator 1: the player has it already.
    expect(merged.items).toEqual({ [SPARK_PLUG]: 4 });
  });

  it("don't count the stash every player starts with", () => {
    const raw = RawProgressionSchema.parse({
      ...envelope.data,
      hideoutModulesProgress: built(`${STASH}-1`),
    });
    expect(mapHideout(raw, stations).levels).toEqual({});
    expect(fresh(built(`${STASH}-1`, `${STASH}-2`)).levels).toEqual({ stash: 2, vents: 1 });
  });
});

describe("the items of an import", () => {
  it("are added up over the levels still to build, ones found in raid apart", () => {
    const parts = [
      { id: `${GENERATOR}-2-4`, complete: false, count: 6 },
      { id: `${GENERATOR}-2-3`, complete: true },
      // Finished, whatever it counts.
      { id: `${GENERATOR}-3-3`, complete: true, count: 1 },
      { id: `${VENTS}-3-1`, complete: false, count: 2 },
      // No further than the level asks for.
      { id: `${VENTS}-3-2`, complete: false, count: 40 },
      { id: "not-in-the-data", complete: true, count: 3 },
    ];
    expect(fresh([], parts).items).toEqual({
      [WIRES]: 20,
      [MOTOR]: 1,
      [itemKey(MOTOR, true)]: 5,
    });
  });

  it("leave out levels built here, in TarkovTracker, or for another station", () => {
    const parts = [
      { id: `${GENERATOR}-1-2`, complete: true },
      { id: `${GENERATOR}-2-4`, complete: true },
      { id: `${VENTS}-3-2`, complete: false, count: 3 },
      { id: `${VENTS}-3-1`, complete: true },
    ];
    expect(fresh(built(`${GENERATOR}-2`), parts).items).toEqual({
      [WIRES]: 3,
      [itemKey(MOTOR, true)]: 4,
    });
    // Generator 3 raises the Vents to 3, which uses theirs.
    expect(fresh(built(`${GENERATOR}-3`), parts).items).toEqual({});
  });

  describe("for a level it builds", () => {
    /** Generator 2 took 15 bundles of wires and a motor. */
    const collected = [
      { id: `${GENERATOR}-2-3`, complete: true },
      { id: `${GENERATOR}-2-4`, complete: true },
      { id: `${VENTS}-3-2`, complete: false, count: 3 },
    ];
    const has = (items: Record<string, number>, levels: Record<string, number> = {}) => ({
      ...EMPTY_HIDEOUT_LOG,
      levels: { security: 1, vents: 1, ...levels },
      items,
    });
    const modules = built(`${GENERATOR}-2`);

    it("come off the player's counts, and what they had beside them stays", () => {
      const merged = merge(has({ [WIRES]: 20, [itemKey(MOTOR, true)]: 2 }), modules, collected);
      expect(merged.items).toEqual({ [WIRES]: 5, [itemKey(MOTOR, true)]: 2 });
    });

    it("never take a count below none, or below what there is for other levels", () => {
      const merged = merge(has({ [WIRES]: 16, [MOTOR]: 1 }), modules, collected);
      expect(merged.items).toEqual({ [WIRES]: 3 });
      expect(merge(has({ [WIRES]: 4 }), modules, collected).items).toEqual({ [WIRES]: 3 });
    });

    it("come off once, however often it is imported", () => {
      const once = merge(has({ [WIRES]: 20, [MOTOR]: 3 }), modules, collected);
      expect(once.items).toEqual({ [WIRES]: 5, [MOTOR]: 2 });
      expect(merge(once, modules, collected)).toEqual(once);
    });

    it("stay when the player had built it here already", () => {
      const own = has({ [WIRES]: 20 }, { generator: 2 });
      expect(merge(own, modules, collected)).toEqual(own);
    });

    it("come off only as far as they were collected, also for a level another one needs", () => {
      // Generator 3 needs Vents 3, which TarkovTracker has 3 of 14 bundles of wires for.
      const merged = merge(has({ [WIRES]: 20 }), built(`${GENERATOR}-3`), collected);
      expect(merged.levels).toMatchObject({ vents: 3 });
      expect(merged.items).toEqual({ [WIRES]: 2 });
    });
  });

  it("keep the larger of the two counts", () => {
    const parts = (count: number) => [{ id: `${GENERATOR}-2-4`, complete: false, count }];
    expect(merge(mine, [], parts(6)).items).toEqual(mine.items);
    const fewer = { ...mine, items: { [WIRES]: 2 } };
    expect(merge(fewer, [], parts(6)).items).toEqual({ [WIRES]: 6 });
  });

  it("skip a count that makes no sense", () => {
    const counts = [0, -4, 0.5, undefined];
    for (const count of counts) {
      expect(fresh([], [{ id: `${GENERATOR}-2-4`, complete: false, count }]).items).toEqual({});
    }
  });
});

describe("an import with no hideout in it", () => {
  it("changes nothing", () => {
    expect(merge(mine, [])).toEqual(mine);
    expect(fresh([])).toEqual(EMPTY_HIDEOUT_LOG);
  });

  it("is told apart from one with a level, an item or a count", () => {
    const has = (hideoutModulesProgress: unknown, hideoutPartsProgress: unknown) =>
      hasHideout(
        RawProgressionSchema.parse({
          ...envelope.data,
          hideoutModulesProgress,
          hideoutPartsProgress,
        }),
      );
    const id = `${GENERATOR}-2-4`;
    expect(has([{ id, complete: false }], [{ id, complete: false, count: 0 }])).toBe(false);
    expect(has(undefined, [{ id, complete: false }])).toBe(false);
    expect(has(built(`${GENERATOR}-1`), [])).toBe(true);
    expect(has([], [{ id, complete: true }])).toBe(true);
    expect(has([], [{ id, complete: false, count: 2 }])).toBe(true);
  });
});
