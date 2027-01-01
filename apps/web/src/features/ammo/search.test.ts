import { beforeAll, describe, expect, it } from "vitest";
import type { AmmoData, AmmoRound } from "@tarkov/data";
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

  it("matches numbers only from their start, and a bore in millimeters", () => {
    // One round of each caliber upstream has, under its real name.
    const names: Readonly<Record<string, string>> = {
      "12g": "12/70 5.25mm buckshot",
      "20g": "20/70 6.2mm buckshot",
      "23x75": "23x75mm Barrikada slug",
      "40mmRU": "40mm VOG-25 grenade",
      "40x46": "40x46mm M406 (HE) grenade",
      "20x1mm": "20x1mm disk",
      "1143x23ACP": ".45 ACP RIP",
      "127x33": ".50 AE FMJ",
      "127x55": "12.7x55mm PS12",
      "127x99": ".50 BMG HP",
      "366TKM": ".366 TKM FMJ",
      "46x30": "4.6x30mm FMJ SX",
      "545x39": "5.45x39mm BP gs",
      "556x45NATO": "5.56x45mm M855",
      "57x28": "5.7x28mm SS190",
      "58x42": "5.8x42mm DBP191",
      "68x51": "6.8x51mm SIG FMJ",
      "762x25TT": "7.62x25mm TT LRN",
      "762x35": ".300 Blackout AP",
      "762x39": "7.62x39mm PS gzh",
      "762x51": "7.62x51mm M80",
      "762x54R": "7.62x54mm R PS gzh",
      "784x49": ".308 ME",
      "86x70": ".338 Lapua Magnum AP",
      "93x64": "9.3x64mm SP",
      "9x18PM": "9x18mm PM P gzh",
      "9x19PARA": "9x19mm Pst gzh",
      "9x21": "9x21mm PS gzh",
      "9x33R": ".357 Magnum FMJ",
      "9x39": "9x39mm SP-5 gs",
    };
    const rounds = Object.entries(names).map(([id, name]): AmmoRound => ({
      ...data.rounds[0]!,
      id,
      name,
      shortName: name.split(" ").slice(1).join(" ") || name,
      caliber: `Caliber${id}`,
    }));
    const ids = (query: string) => searchRounds(rounds, query, []).map((r) => r.id);
    const nine = ["9x18PM", "9x19PARA", "9x21", "9x39"];
    for (const [query, expected] of [
      ["9mm", nine],
      ["9 mm", nine],
      ["9 mm pst", ["9x19PARA"]],
      [".45", ["1143x23ACP"]],
      ["45", ["1143x23ACP", "556x45NATO"]],
      ["45 acp", ["1143x23ACP"]],
      ["5.45", ["545x39"]],
      ["545", ["545x39"]],
      ["7.62mm", ["762x25TT", "762x39", "762x51", "762x54R"]],
      ["5.25mm", ["12g"]],
      ["40 mm", ["40mmRU", "40x46"]],
      ["x39", ["545x39", "762x39", "9x39"]],
    ] as const) {
      expect([query, ids(query).sort()]).toEqual([query, [...expected].sort()]);
    }
  });

  it("matches everything when empty, and nothing it does not know", () => {
    expect(found("  ")).toHaveLength(data.rounds.length);
    expect(found("-")).toHaveLength(data.rounds.length);
    expect(found("blaster")).toEqual([]);
  });
});
