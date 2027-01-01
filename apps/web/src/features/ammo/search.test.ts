import { beforeAll, describe, expect, it } from "vitest";
import type { AmmoData } from "@tarkov/data";
import { C12, C556, C762 } from "../../test/ammo.js";
import { capturedAmmoData } from "../../test/captured-data.js";
import { searchRounds, type SearchedGun } from "./search.js";

let data: AmmoData;
beforeAll(async () => {
  data = await capturedAmmoData();
});

const found = (query: string, guns: readonly SearchedGun[] = data.guns) =>
  searchRounds(data.rounds, query, guns);
const names = (query: string) => found(query).map((r) => r.shortName);
const calibers = (query: string, guns?: readonly SearchedGun[]) => [
  ...new Set(found(query, guns).map((r) => r.caliber)),
];

describe("searchRounds", () => {
  it("finds a round by name, whatever the case, spaces and hyphens", () => {
    expect(names("m855a1")).toEqual(["M855A1"]);
    expect(names("M855 A1")).toEqual(["M855A1"]);
    expect(names("ap20")).toEqual(["AP-20"]);
    expect(names("poleva 3")).toEqual(["Poleva-3"]);
  });

  it("finds a caliber as shown, with or without its dot, and with any cross", () => {
    for (const query of ["5.56", "5.56x45", "556", "5.56×45", "5.56 x 45"]) {
      expect(calibers(query)).toEqual([C556]);
    }
    expect(calibers("12 gauge")).toEqual([C12]);
    expect(calibers(".308 me")).toEqual(["Caliber784x49"]);
  });

  it("finds a round by caliber and name together", () => {
    expect(names("7.62x39 fmj")).toEqual(["FMJ"]);
    expect(names("fmj 5.56")).toEqual(["FMJ"]);
  });

  it("finds the rounds of a gun, by its name or a saved build's", () => {
    expect(calibers("m4a1")).toEqual([C556]);
    expect(calibers("Colt M4")).toEqual([C556]);
    const builds = [{ name: "Night AK", caliber: C762 }];
    expect(calibers("night", builds)).toEqual([C762]);
    expect(calibers("night ak", builds)).toEqual([C762]);
  });

  it("matches a gun's name only from the start of a word or number", () => {
    const hk = [{ name: "HK 416A5", shortName: "HK 416A5", caliber: C556 }];
    expect(calibers("416", hk)).toEqual([C556]);
    // "k4" is inside "HK 416", and no round has it.
    expect(calibers("k4", hk)).toEqual([]);
  });

  it("finds a build named in any script, or starting with a bracket", () => {
    const named = (name: string) => [{ name, caliber: C762 }];
    for (const [name, ...queries] of [
      ["Ночной АК", "ночной", "НОЧНОЙ АК", "ак"],
      ["Éclair", "éclair", "ÉCLAIR", "e\u0301clair"],
      ["Mon éclair 2", "éclair", "éclair 2"],
      ["(raid) Saiga_12", "(raid)", "raid", "saiga_12", "(raid) saiga"],
      ["我的夜枪", "夜", "我的"],
    ] as const) {
      for (const query of queries) {
        expect([query, calibers(query, named(name))]).toEqual([query, [C762]]);
      }
    }
    expect(calibers("день", named("Ночной АК"))).toEqual([]);
  });

  it("looks for the words apart only when nothing holds them together", () => {
    // "9" and "mm" are each in most rounds here; only the 9 mm ones hold "9mm".
    expect(names("9mm").length).toBeGreaterThan(0);
    expect(names("9 mm")).toEqual(names("9mm"));
    expect(data.rounds.filter((r) => /9/.test(r.name) && /mm/.test(r.name)).length).toBeGreaterThan(
      names("9mm").length,
    );
  });

  it("matches everything when empty, and nothing it does not know", () => {
    expect(found("  ")).toHaveLength(data.rounds.length);
    expect(found("-")).toHaveLength(data.rounds.length);
    expect(found("blaster")).toEqual([]);
  });
});
