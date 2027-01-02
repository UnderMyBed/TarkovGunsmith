import { describe, expect, it } from "vitest";
import { see, upgrade } from "./testing.js";
import { upgradeGroups, type ListGroup } from "./groups.js";
import { pinned, pinOf } from "./pin.js";

const keys = (groups: readonly ListGroup[]) =>
  groups.map(({ id, entries }) => [id, ...entries.slice(0, 3).map(({ key }) => key)]);

describe("a pinned row", () => {
  const groups = upgradeGroups(see(), "next");

  it("keeps its place, drawn as the same row, with another level in it", () => {
    const now = pinned(groups, pinOf(groups, "lavatory 3"), upgrade("Stash 3"));
    const missing = now.find(({ id }) => id === "missing")!;
    expect(missing.entries[0]).toMatchObject({ key: "stash 3", slot: "lavatory 3" });
    expect(missing.entries.filter(({ key }) => key === "stash 3")).toHaveLength(1);
    const slots = missing.entries.map(({ slot, key }) => slot ?? key);
    expect(new Set(slots).size).toBe(slots.length);
  });

  it("keeps its group when nothing else is in it", () => {
    const pin = pinOf(groups, "rest-space 3");
    const without = groups.filter(({ id }) => id !== "ready");
    expect(keys(pinned(without, pin, upgrade("Rest Space 3")))[0]).toEqual([
      "ready",
      "rest-space 3",
    ]);
  });

  it("stays without a row when it had none", () => {
    const now = pinned(groups, pinOf(groups, "bitcoin-farm 3"), upgrade("Vents 3"));
    expect(now.flatMap(({ entries }) => entries.map(({ key }) => key))).not.toContain("vents 3");
  });
});
