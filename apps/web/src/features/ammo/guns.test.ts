import { beforeAll, describe, expect, it } from "vitest";
import type { AmmoData } from "@tarkov/data";
import { C556, C762 } from "../../test/ammo.js";
import { capturedAmmoData } from "../../test/captured-data.js";
import { parseSavedBuild, type SavedBuild } from "../builds/saved-builds.js";
import { buildGuns, gunChips } from "./guns.js";

const M4A1 = "5447a9cd4bdc2dbd208b4567";
const PM = "5448bd6b4bdc2dfc2f8b4569";
const TT = "5b3b713c5acfc4330140bd8d";

let data: AmmoData;
beforeAll(async () => {
  data = await capturedAmmoData();
});

/** A build as stored, `updatedAt` being the only clock. */
function saved(id: string, weaponId: string, updatedAt: number, name?: string): SavedBuild {
  const build = {
    version: name === undefined ? 3 : 6,
    weaponId,
    attachments: {},
    orphaned: [],
    createdAt: "2026-12-30T00:00:00.000Z",
    ...(name === undefined ? {} : { name }),
  };
  const entry = { saved: 1, updatedAt, build, locked: [], aside: [], bought: null };
  const parsed = parseSavedBuild(id, JSON.stringify(entry));
  if (parsed === null) throw new Error("the test's build is not a valid one");
  return parsed;
}

describe("gunChips", () => {
  it("names each gun by its build, or by the gun, last changed first", () => {
    const builds = [saved("a", PM, 1), saved("b", M4A1, 3, "Night M4"), saved("c", TT, 2, "   ")];
    expect(gunChips(builds, data)).toEqual([
      { buildId: "b", gunId: M4A1, name: "Night M4", caliber: C556 },
      { buildId: "c", gunId: TT, name: "TT Gold", caliber: "Caliber762x25TT" },
      { buildId: "a", gunId: PM, name: "PM", caliber: "Caliber9x18PM" },
    ]);
  });

  it("keeps one chip per gun: its last changed build", () => {
    const builds = [saved("old", M4A1, 1, "Old"), saved("new", M4A1, 2, "New")];
    expect(gunChips(builds, data).map((c) => c.name)).toEqual(["New"]);
  });

  it("keeps two guns of one caliber, and two of one name in different calibers", () => {
    const m4 = data.guns.find((g) => g.id === M4A1)!;
    const guns = [m4, { ...m4, id: "same-caliber" }, { ...m4, id: "other", caliber: C762 }];
    const builds = [
      saved("1", M4A1, 3, "Raid gun"),
      saved("2", "same-caliber", 2, "Spare"),
      saved("3", "other", 1, "Raid gun"),
    ];
    expect(gunChips(builds, { ...data, guns }).map((c) => [c.name, c.caliber])).toEqual([
      ["Raid gun", C556],
      ["Spare", C556],
      ["Raid gun", C762],
    ]);
  });

  it("stops at four, and skips guns that are not in the data", () => {
    const m4 = data.guns.find((g) => g.id === M4A1)!;
    const guns = ["1", "2", "3", "4", "5"].map((id) => ({ ...m4, id }));
    const builds = [
      saved("gone", "not-in-the-data", 9),
      ...guns.map((g, i) => saved(`b${g.id}`, g.id, 5 - i)),
    ];
    expect(gunChips(builds, { ...data, guns }).map((c) => c.gunId)).toEqual(["1", "2", "3", "4"]);
  });

  it("is empty with no builds", () => {
    expect(gunChips([], data)).toEqual([]);
  });
});

describe("buildGuns", () => {
  it("keeps every build, for a search by any of their names", () => {
    const builds = [saved("a", M4A1, 1, "Old"), saved("b", M4A1, 2, "New"), saved("c", "gone", 3)];
    expect(buildGuns(builds, data).map((g) => g.name)).toEqual(["New", "Old"]);
  });
});
