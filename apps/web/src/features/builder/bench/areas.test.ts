import { describe, expect, it } from "vitest";
import { M4A1_24 } from "../../../test/m4a1-24.js";
import { areaOf, indentOf, listNames, slotName, slotTitles } from "./areas.js";

describe("areaOf", () => {
  it("groups the 24-part M4A1 as the board does", () => {
    const counts: Record<string, number> = {};
    for (const path of Object.keys(M4A1_24)) counts[areaOf(path)] = (counts[areaOf(path)] ?? 0) + 1;
    expect(counts).toEqual({ Barrel: 4, Lights: 2, Handguard: 6, Sights: 7, Body: 4, Stock: 1 });
  });

  it.each([
    ["mod_stock/mod_handguard/mod_tactical", "Lights"],
    ["mod_stock/mod_handguard", "Handguard"],
    ["mod_stock/mod_pistol_grip", "Body"],
    ["mod_stock/mod_mount", "Stock"],
    ["mod_reciever/mod_stock_000", "Stock"],
    ["mod_mount/mod_scope", "Sights"],
    ["mod_scope/mod_mount", "Sights"],
    ["mod_pistolgrip", "Body"],
    ["mod_magazine/camora_000", "Body"],
    ["mod_launcher", "Barrel"],
  ])("puts %s with %s", (path, area) => {
    expect(areaOf(path)).toBe(area);
  });
});

describe("slotName", () => {
  const name = (path: string) => slotName({ path, name: "Upstream name" });
  it("names slots in plain words", () => {
    expect(name("mod_reciever")).toBe("Upper receiver");
    expect(name("mod_charge/mod_charge_001")).toBe("Latch");
    expect(name("mod_tactical_002")).toBe("Light or laser");
    expect(name("mod_mount_003")).toBe("Rail section");
    expect(name("mod_reciever/mod_scope")).toBe("Sight");
    expect(name("mod_reciever/mod_scope/mod_scope")).toBe("Sight or mount");
    expect(name("mod_pistolgrip")).toBe("Pistol grip");
  });
  it("keeps upstream's name for a slot it does not know", () => {
    expect(name("mod_new_thing")).toBe("Upstream name");
  });
});

describe("indentOf", () => {
  it("counts only the parts of the same area above it", () => {
    expect(indentOf("mod_reciever/mod_barrel")).toBe(0);
    expect(indentOf("mod_reciever/mod_barrel/mod_muzzle/mod_muzzle")).toBe(2);
    expect(indentOf("mod_reciever/mod_handguard/mod_tactical")).toBe(0);
    expect(indentOf("mod_scope/mod_scope/mod_scope/mod_scope/mod_scope")).toBe(3);
  });
});

it("numbers slots of one part that would read the same", () => {
  const slot = (path: string) => ({ path, name: "Mount" });
  const titles = slotTitles([
    slot("mod_handguard"),
    slot("mod_handguard/mod_mount_000"),
    slot("mod_handguard/mod_mount_001"),
    slot("mod_barrel/mod_mount"),
  ]);
  expect([...titles.values()]).toEqual([
    "Handguard",
    "Rail section 1",
    "Rail section 2",
    "Rail section",
  ]);
});

it("lists names as a sentence does", () => {
  expect(listNames([])).toBe("");
  expect(listNames(["A"])).toBe("A");
  expect(listNames(["A", "B", "C"])).toBe("A, B and C");
});
