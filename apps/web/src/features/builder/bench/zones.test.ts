import { describe, expect, it } from "vitest";
import { M4A1_24 } from "../../../test/m4a1-24.js";
import { shareColumns, zonesOf, zoneWidth } from "./zones.js";

const slot = (path: string, fitted = true) => ({ path, fitted });

describe("zonesOf", () => {
  it("lays the 24-part M4A1 out from the sights and the muzzle to the stock", () => {
    const zones = zonesOf(Object.keys(M4A1_24).map((path) => slot(path)));
    expect(zones.map((z) => [z.name, z.slots.length])).toEqual([
      ["Sights", 7],
      ["Barrel", 4],
      ["Handguard and lights", 8],
      ["Body", 4],
      ["Stock", 1],
    ]);
  });

  it("puts what screws onto the muzzle first, and open slots last", () => {
    const barrel = "mod_reciever/mod_barrel";
    const [zone] = zonesOf([
      slot(barrel),
      slot(`${barrel}/mod_muzzle`),
      slot(`${barrel}/mod_muzzle/mod_muzzle`),
      slot(`${barrel}/mod_muzzle/mod_muzzle/mod_muzzle`, false),
      slot(`${barrel}/mod_gas_block`, false),
    ]);
    expect(zone!.slots.map((s) => s.path.slice(barrel.length))).toEqual([
      "/mod_muzzle/mod_muzzle",
      "/mod_muzzle",
      "",
      "/mod_muzzle/mod_muzzle/mod_muzzle",
      "/mod_gas_block",
    ]);
  });

  it("leaves out zones the gun has no slots for", () => {
    expect(zonesOf([slot("mod_magazine")]).map((z) => z.name)).toEqual(["Body"]);
  });
});

describe("shareColumns", () => {
  it("gives the crowded zones the room, and fits the width", () => {
    const columns = shareColumns([4, 10, 5, 1], 972, 86)!;
    expect(columns).toEqual([2, 4, 2, 1]);
    const width = columns.reduce((sum, c) => sum + zoneWidth(c, 86), 0) + 3 * 10;
    expect(width).toBeLessThanOrEqual(972);
  });

  it("gives no zone more columns than it has parts", () => {
    expect(shareColumns([1, 2, 1], 2000, 86)).toEqual([1, 2, 1]);
  });

  it("stacks the zones when there is no room side by side", () => {
    expect(shareColumns([4, 10, 5, 1], 358, 86)).toBeNull();
  });
});
