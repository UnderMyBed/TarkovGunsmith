import { describe, expect, it } from "vitest";
import { FIRST_CHOICES, parseChoices } from "./kept.js";

describe("parseChoices", () => {
  it("reads back what it was given", () => {
    const kept = {
      mode: "season",
      side: "scav",
      layers: { quests: false, exits: true, bosses: false, locks: true, stashes: true },
      map: "woods",
    };
    expect(parseChoices(JSON.stringify(kept))).toEqual(kept);
  });

  it.each([null, "", "{", "null", "3", '"pve"', "[]", "{}"])(
    "has the first choices for %j",
    (raw) => {
      expect(parseChoices(raw)).toEqual(FIRST_CHOICES);
    },
  );

  it("keeps the parts it can read", () => {
    const raw = { mode: "arena", side: "scav", layers: { locks: true, exits: "no" }, map: 4 };
    expect(parseChoices(JSON.stringify(raw))).toEqual({
      ...FIRST_CHOICES,
      side: "scav",
      layers: { ...FIRST_CHOICES.layers, locks: true },
    });
  });
});
