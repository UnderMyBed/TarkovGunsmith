import { beforeAll, describe, expect, it } from "vitest";
import type { AmmoData } from "@tarkov/data";
import { C12, C556, C762 } from "../../test/ammo.js";
import { capturedAmmoData } from "../../test/captured-data.js";
import { matchesSearch } from "./search.js";

let data: AmmoData;
beforeAll(async () => {
  data = await capturedAmmoData();
});

const found = (query: string, guns: AmmoData["guns"] = data.guns) =>
  data.rounds.filter((r) => matchesSearch(r, query, guns));
const names = (query: string) => found(query).map((r) => r.shortName);
const calibers = (query: string, guns?: Parameters<typeof matchesSearch>[2]) => [
  ...new Set(
    data.rounds.filter((r) => matchesSearch(r, query, guns ?? data.guns)).map((r) => r.caliber),
  ),
];

describe("matchesSearch", () => {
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

  it("matches everything when empty, and nothing it does not know", () => {
    expect(found("  ")).toHaveLength(data.rounds.length);
    expect(found("-")).toHaveLength(data.rounds.length);
    expect(found("blaster")).toEqual([]);
  });
});
