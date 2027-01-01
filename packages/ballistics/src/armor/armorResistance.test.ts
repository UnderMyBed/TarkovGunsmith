import { describe, expect, it } from "vitest";
import { armorResistance } from "./armorResistance.js";

describe("armorResistance", () => {
  // Worked by hand from the original's formula: 121 - 5000 / (45 + 2 × durability).
  it.each([
    { armorClass: 4, durability: 100, resistance: 40.236735 },
    { armorClass: 4, durability: 50, resistance: 34.606897 },
    { armorClass: 6, durability: 0, resistance: 5.933333 },
  ])(
    "is $resistance for class $armorClass at $durability%",
    ({ armorClass, durability, resistance }) => {
      expect(armorResistance(armorClass, durability)).toBeCloseTo(resistance, 5);
    },
  );
});
