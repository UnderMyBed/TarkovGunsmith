import { describe, expect, it } from "vitest";
import { caliberName } from "./calibers.js";

describe("caliberName", () => {
  it("names a caliber as players do, and one it doesn't know by upstream's digits", () => {
    expect(
      ["Caliber556x45NATO", "Caliber40mmRU", "Caliber40x46", "Caliber1x1"].map(caliberName),
    ).toEqual(["5.56x45", "40 mm VOG", "40x46 grenades", "1x1"]);
  });
});
