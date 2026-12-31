import { describe, expect, it } from "vitest";
import { byName, searchGuns, type SearchedGun } from "./gun-search.js";

const gun = (shortName: string, caliber: string, name = shortName): SearchedGun => ({
  name,
  shortName,
  class: "assault-rifle",
  properties: { caliber },
});
const AK74 = gun("AK-74", "Caliber545x39", "Kalashnikov AK-74 5.45x39 assault rifle");
const AK101 = gun("AK-101", "Caliber556x45NATO");
const DEAGLE = gun("Desert Eagle L5", "Caliber127x33");
const guns = [AK101, AK74, DEAGLE];

describe("searchGuns", () => {
  it.each([
    ["ak74", [AK74]],
    ["AK-74", [AK74]],
    ["kalash 5.45", [AK74]],
    ["ak", [AK101, AK74]],
    ["5.56", [AK101]],
    // The name players know the caliber by, not upstream's id.
    [".50 AE", [DEAGLE]],
    ["  ", guns],
    ["ak .50", []],
  ])("finds the guns for %j", (search, found) => {
    expect(searchGuns(guns, search)).toEqual(found);
  });
});

it("sorts numbers in names by value", () => {
  expect([...guns].sort(byName)).toEqual([AK74, AK101, DEAGLE]);
});
