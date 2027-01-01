import { beforeAll, describe, expect, it } from "vitest";
import type { AmmoData } from "@tarkov/data";
import { C12, C556, profileAt, roundNamed } from "../../test/ammo.js";
import { capturedAmmoData } from "../../test/captured-data.js";
import { armorPreset, targetOf } from "./armor.js";
import { evaluateRounds, type AmmoRow } from "./evaluate.js";
import { sortRounds, type RoundSort } from "./sort.js";

let data: AmmoData;
beforeAll(async () => {
  data = await capturedAmmoData();
});

const rowsOf = (...calibers: string[]) =>
  evaluateRounds(
    data.rounds.filter((r) => calibers.includes(r.caliber)),
    targetOf(armorPreset(4, data), data, 1),
    profileAt(2),
  );
const names = (rows: readonly AmmoRow[]) => rows.map((r) => r.round.shortName);

describe("sortRounds", () => {
  it("puts explosives last by hits to kill", () => {
    expect(names(sortRounds(rowsOf("Caliber40x46", C556), "kill")).at(-1)).toBe("M386");
  });

  it("keeps a round that never kills ahead of an explosive", () => {
    const [shell, grenade] = ["5.25mm", "M386"].map((name) =>
      rowsOf(C12, "Caliber40x46").find((r) => r.round.shortName === name)!,
    );
    const hopeless = { ...shell!, kill: { curve: [0], hitsToKill: null, plateBrokenAfter: null } };
    expect(names(sortRounds([grenade!, hopeless], "kill"))).toEqual(["5.25mm", "M386"]);
  });

  it("counts every pellet of a shell as damage", () => {
    const sorted = names(sortRounds(rowsOf(C12), "damage"));
    // 8 pellets of 50, 9 of 35, 8 of 39, 8 of 37, then one slug of 265.
    expect(sorted.slice(0, 5)).toEqual(["Magnum", "Express", "7mm", "5.25mm", "RIP"]);
  });

  it("sorts by penetration, highest first", () => {
    const pen = sortRounds(rowsOf(C556), "penetration").map((r) => r.round.penetration);
    expect(pen).toEqual([...pen].sort((a, b) => b - a));
  });

  it("puts what can be bought first, cheapest first, and no price last", () => {
    const sorted = sortRounds(rowsOf(C556), "buy");
    expect(names(sorted).slice(0, 5)).toEqual(["HP", "FMJ", "RRLP", "M856", "Warmage"]);
    expect(names(sorted).slice(5, 8)).toEqual(["M855", "SOST", "M856A1"]);
    expect(names(sorted).slice(-2)).toEqual(["SSA AP", "M995"]);
  });

  it("gives one order whatever order it is given, and leaves its input alone", () => {
    const rows = rowsOf(C556, C12, "Caliber40x46");
    const before = names(rows);
    for (const sort of ["kill", "damage", "penetration", "buy"] satisfies RoundSort[]) {
      expect(names(sortRounds([...rows].reverse(), sort))).toEqual(names(sortRounds(rows, sort)));
    }
    expect(names(rows)).toEqual(before);
  });

  it("orders two identical rounds by id", () => {
    const fmj = roundNamed(data, "FMJ", C556);
    const twins = ["b", "a"].map((id) => ({ ...fmj, id }));
    const rows = evaluateRounds(twins, { plate: null, soft: null }, null);
    expect(sortRounds(rows, "kill").map((r) => r.round.id)).toEqual(["a", "b"]);
  });
});
