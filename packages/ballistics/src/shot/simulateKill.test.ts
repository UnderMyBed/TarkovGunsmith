import { describe, expect, it } from "vitest";
import * as AMMO from "../__fixtures__/ammo.js";
import {
  AVS_SOFT,
  DRD_SOFT,
  ELAPHROS_PLATE,
  ESAPI_PLATE,
  PACA_SOFT,
  SAPI_PLATE,
  SIX_B12_PLATE,
  worn,
} from "../__fixtures__/layers.js";
import type { ArmorLayer } from "../types.js";
import { simulateKill } from "./simulateKill.js";

const CHEST = 85;

/** Shots with no chance of a kill. */
const none = (shots: number): number[] => Array.from({ length: shots }, () => 0);

const withoutBlunt = (plate: ArmorLayer | null): ArmorLayer | null =>
  plate && { ...plate, bluntThroughput: 0 };

function expectCurve(actual: readonly number[], expected: readonly number[]): void {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((chance, i) => expect(actual[i]).toBeCloseTo(chance, 8));
}

/**
 * From an independent Python port of the original's `MultiLayerSimulation_EngineV2`, in which a
 * plate that stops a round passes no damage on.
 */
const ORIGINAL = [
  {
    label: "M855, class 4 plate over a class 3 vest",
    ammo: AMMO.M855,
    plate: ELAPHROS_PLATE,
    soft: AVS_SOFT,
    hitsToKill: 8,
    curve: [
      ...none(4),
      0.000001011,
      0.001431558,
      0.312114968,
      0.962836393,
      0.999473295,
      0.999998578,
    ],
  },
  {
    label: "M995, class 6 plate over a class 3 vest",
    ammo: AMMO.M995,
    plate: ESAPI_PLATE,
    soft: AVS_SOFT,
    hitsToKill: 4,
    curve: [0, 0, 0.115023745, 0.616640916, 0.974472878, 0.999610313, 0.999998962],
  },
  {
    label: "7.62x39 BP, class 5 plate over a class 3 vest",
    ammo: AMMO.BP_762,
    plate: SAPI_PLATE,
    soft: AVS_SOFT,
    hitsToKill: 3,
    curve: [0, 0, 0.899350306, 0.995648039, 0.999931603],
  },
  {
    label: "7.62x39 PS, class 5 plate alone",
    ammo: AMMO.PS_762,
    plate: SAPI_PLATE,
    soft: null,
    hitsToKill: 5,
    curve: [0, 0, 0, 0.002344029, 0.797235302, 0.996242823, 1],
  },
  {
    label: "9x19 Pst, class 2 vest",
    ammo: AMMO.PST_9X19,
    plate: null,
    soft: PACA_SOFT,
    hitsToKill: 3,
    curve: [0, 0, 0.969651298, 0.99989589, 1],
  },
  {
    label: "9x19 AP 6.3, class 3 vest at half durability",
    ammo: AMMO.AP_63_9X19,
    plate: null,
    soft: worn(DRD_SOFT, 0.5),
    hitsToKill: 3,
    curve: [0, 0, 0.995131747, 0.999997775],
  },
  {
    label: "M855, class 5 plate and class 3 vest at half durability",
    ammo: AMMO.M855,
    plate: worn(SAPI_PLATE, 0.5),
    soft: worn(AVS_SOFT, 0.5),
    hitsToKill: 5,
    curve: [0, 0, 0, 0.02676586, 0.94052455, 0.998857764, 0.99999467],
  },
  {
    label: "7mm buckshot, class 4 plate over a class 3 vest",
    ammo: AMMO.BUCKSHOT_7MM,
    plate: ELAPHROS_PLATE,
    soft: AVS_SOFT,
    hitsToKill: 9,
    curve: [...none(8), 1],
  },
  {
    label: "Magnum buckshot, class 2 vest",
    ammo: AMMO.MAGNUM_BUCKSHOT,
    plate: null,
    soft: PACA_SOFT,
    hitsToKill: 2,
    curve: [0, 1],
  },
  {
    label: "Lead slug, class 2 vest",
    ammo: AMMO.LEAD_SLUG,
    plate: null,
    soft: PACA_SOFT,
    hitsToKill: 2,
    curve: [0.390586656, 1],
  },
  {
    label: "Lead slug, class 4 plate and class 3 vest at 75% durability",
    ammo: AMMO.LEAD_SLUG,
    plate: worn(ELAPHROS_PLATE, 0.75),
    soft: worn(AVS_SOFT, 0.75),
    hitsToKill: 9,
    curve: [...none(7), 0.01132214, 0.978060837, 1],
  },
  {
    // Shot 8 lands just past even odds, so this pins what counts as a kill.
    label: "5.45 PS, class 4 plate over a class 3 vest",
    ammo: AMMO.PS_545,
    plate: ELAPHROS_PLATE,
    soft: AVS_SOFT,
    hitsToKill: 8,
    curve: [...none(5), 0.000000037, 0.001455041, 0.539582, 0.936700986, 0.998728619, 0.999990029],
  },
  {
    // The plate lets through under 1% at first, so this pins the original's minimum vest wear.
    label: "5.7x28 R37.X, class 3 plate and class 3 vest at 75% durability",
    ammo: AMMO.R37X_57,
    plate: worn(SIX_B12_PLATE, 0.75),
    soft: worn(AVS_SOFT, 0.75),
    hitsToKill: 39,
    curve: [
      ...none(28),
      0.000000002,
      0.000000027,
      0.000000273,
      0.000002601,
      0.0000231,
      0.000171486,
      0.004659602,
      0.02016307,
      0.067069863,
      0.371745742,
      0.906367225,
      0.998621994,
    ],
  },
  {
    // The same minimum, for a round that could still get through the vest.
    label: "M855, class 6 plate over a class 2 vest",
    ammo: AMMO.M855,
    plate: ESAPI_PLATE,
    soft: PACA_SOFT,
    hitsToKill: 9,
    curve: [...none(8), 0.953176442, 0.999441577, 0.999999581],
  },
  {
    label: "5.56 HP, no armor",
    ammo: AMMO.HP_556,
    plate: null,
    soft: null,
    hitsToKill: 2,
    curve: [0, 1],
  },
];

/** With the plates' real blunt throughput, from the Ammo page's reference implementation. */
const WITH_BLUNT = [
  {
    label: "M855, class 4 plate over a class 3 vest",
    ammo: AMMO.M855,
    plate: ELAPHROS_PLATE,
    soft: AVS_SOFT,
    hitsToKill: 7,
    plateBrokenAfter: 7,
    curve: [...none(4), 0.000005135, 0.10800712, 0.963287471, 1],
  },
  {
    label: "5.56 HP, class 4 plate over a class 3 vest",
    ammo: AMMO.HP_556,
    plate: ELAPHROS_PLATE,
    soft: AVS_SOFT,
    hitsToKill: 23,
    plateBrokenAfter: null,
    curve: [...none(22), 1],
  },
  {
    label: "7mm buckshot, class 4 plate over a class 3 vest",
    ammo: AMMO.BUCKSHOT_7MM,
    plate: ELAPHROS_PLATE,
    soft: AVS_SOFT,
    hitsToKill: 6,
    plateBrokenAfter: 6,
    curve: [...none(5), 1],
  },
  {
    label: "9x19 Pst, class 6 plate over a class 3 vest",
    ammo: AMMO.PST_9X19,
    plate: ESAPI_PLATE,
    soft: AVS_SOFT,
    hitsToKill: 16,
    plateBrokenAfter: 13,
    curve: [...none(13), 0.004959357, 0.192475571, 0.937700991, 1],
  },
  {
    label: "M995, class 5 plate alone at half durability",
    ammo: AMMO.M995,
    plate: worn(SAPI_PLATE, 0.5),
    soft: null,
    hitsToKill: 3,
    plateBrokenAfter: 2,
    curve: [0, 0, 0.9992022, 1],
  },
];

describe("simulateKill", () => {
  it.each(ORIGINAL)(
    "matches the original engine: $label",
    ({ ammo, plate, soft, hitsToKill, curve }) => {
      const result = simulateKill({ ammo, plate: withoutBlunt(plate), soft, health: CHEST });
      expectCurve(result.curve, curve);
      expect(result.hitsToKill).toBe(hitsToKill);
    },
  );

  it.each(WITH_BLUNT)(
    "adds the blunt damage a plate lets through: $label",
    ({ ammo, plate, soft, hitsToKill, plateBrokenAfter, curve }) => {
      const result = simulateKill({ ammo, plate, soft, health: CHEST });
      expectCurve(result.curve, curve);
      expect(result.hitsToKill).toBe(hitsToKill);
      expect(result.plateBrokenAfter).toBe(plateBrokenAfter);
    },
  );

  it("lands a shell's pellets one after another", () => {
    const target = { plate: null, soft: PACA_SOFT, health: CHEST };
    const shell = simulateKill({ ammo: AMMO.BUCKSHOT_7MM, ...target });
    const pellet = simulateKill({
      ammo: { ...AMMO.BUCKSHOT_7MM, projectileCount: 1 },
      ...target,
    });
    expect(pellet.hitsToKill).not.toBeNull();
    expect(shell.hitsToKill).toBe(Math.ceil(pellet.hitsToKill! / 8));
  });

  it("gives up after 40 shots", () => {
    const result = simulateKill({
      ammo: AMMO.HP_556,
      plate: withoutBlunt(ESAPI_PLATE),
      soft: AVS_SOFT,
      health: CHEST,
    });
    expect(result).toEqual({ curve: none(40), hitsToKill: null, plateBrokenAfter: null });
  });

  it("treats worn-out armor as no armor", () => {
    const bare = { ammo: AMMO.M855, plate: null, soft: null, health: CHEST };
    expect(simulateKill({ ...bare, plate: worn(ESAPI_PLATE, 0), soft: worn(AVS_SOFT, 0) })).toEqual(
      simulateKill(bare),
    );
  });

  it("lets the same blunt damage past a worn-out vest as past none", () => {
    const hit = { ammo: AMMO.M855, plate: ELAPHROS_PLATE, health: CHEST };
    expect(simulateKill({ ...hit, soft: worn(AVS_SOFT, 0) })).toEqual(
      simulateKill({ ...hit, soft: null }),
    );
  });

  it("treats durability above the maximum as full", () => {
    // A Pst through a fresh class 2 vest does 33.6 damage, and any extra resistance brings it
    // under the 33 health here.
    const hit = { ammo: AMMO.PST_9X19, plate: null, health: 33 };
    const fresh = simulateKill({ ...hit, soft: PACA_SOFT });
    const over = simulateKill({ ...hit, soft: worn(PACA_SOFT, 2) });
    expect(fresh.curve[0]).toBeCloseTo(0.885851962, 8);
    expect(over.curve[0]).toBe(fresh.curve[0]);
  });

  it("scales with the health behind the armor", () => {
    const hit = { ammo: AMMO.M855, plate: null, soft: null };
    expect(simulateKill({ ...hit, health: 54 }).hitsToKill).toBe(1);
    expect(simulateKill({ ...hit, health: 54.01 }).hitsToKill).toBe(2);
  });

  const plates = [null, ELAPHROS_PLATE, SAPI_PLATE, ESAPI_PLATE];
  const softs = [null, PACA_SOFT, DRD_SOFT, AVS_SOFT];
  const conditions = [1, 0.75, 0.5, 0.05];
  const targets = plates.flatMap((plate) =>
    softs.flatMap((soft) =>
      conditions.map((share) => ({
        plate: plate && worn(plate, share),
        soft: soft && worn(soft, share),
        health: CHEST,
      })),
    ),
  );

  it.each(Object.values(AMMO))("holds its bounds on every target: $name", (ammo) => {
    const bare = simulateKill({ ammo, plate: null, soft: null, health: CHEST });
    expect(bare.hitsToKill).not.toBeNull();
    for (const target of targets) {
      const { curve, hitsToKill } = simulateKill({ ammo, ...target });
      let previous = 0;
      for (const chance of curve) {
        expect(chance).toBeGreaterThanOrEqual(previous);
        expect(chance).toBeLessThanOrEqual(1);
        previous = chance;
      }
      expect(bare.hitsToKill!).toBeLessThanOrEqual(hitsToKill ?? Infinity);
    }
  });
});
