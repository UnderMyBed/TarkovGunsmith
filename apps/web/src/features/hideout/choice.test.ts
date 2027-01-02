import { expect, it } from "vitest";
import { craftGroups } from "./craft-groups.js";
import { findRow, isChosen, regrouped, rowId } from "./choice.js";
import { upgradeGroups } from "./groups.js";
import { craft, see } from "./testing.js";

it("gives a row that is twice on the page an id for each, and every row one of its own", () => {
  const view = see();
  const groups = [
    ...craftGroups(view, { seconds: 28_800, station: null, query: "" }),
    ...upgradeGroups(view, "all"),
  ];
  const ids = groups.flatMap(({ id, entries }) => entries.map((entry) => rowId(id, entry)));
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.filter((id) => /\s/.test(id))).toEqual([]);
});

it("finds a row, and how many come before it", () => {
  const groups = upgradeGroups(see(), "next");
  const before = groups[0]!.count;
  expect(findRow(groups, { kind: "upgrade", key: groups[1]!.entries[0]!.key })).toEqual({
    group: groups[1]!.id,
    at: before,
  });
  expect(findRow(groups, { kind: "upgrade", key: "bitcoin-farm 3" })).toBeNull();
});

it("opens a craft in the group it was pressed in", () => {
  const { id: key } = craft("Bundle of wires");
  const entry = { kind: "craft", key } as const;
  const chosen = { ...entry, group: "best" };
  expect([isChosen(chosen, "best", entry), isChosen(chosen, "wanted", entry)]).toEqual([
    true,
    false,
  ]);
  const item = { kind: "item", key: "x", need: "x:fir" } as const;
  expect(isChosen(item, "items", { kind: "item", key: "x" })).toBe(true);
  expect(isChosen(null, "items", { kind: "item", key: "x" })).toBe(false);
});

it("keeps a craft open when it changes groups, and where it is while it has not", () => {
  const groups = craftGroups(see(), { seconds: 28_800, station: null, query: "" });
  const { id: key } = craft("Bundle of wires");
  const first = findRow(groups, { kind: "craft", key })!.group;
  const chosen = { kind: "craft", key, group: "" } as const;
  expect(regrouped(groups, chosen)).toEqual({ ...chosen, group: first });
  for (const { id: group, entries } of groups) {
    if (entries.some((entry) => entry.key === key)) {
      expect(regrouped(groups, { ...chosen, group })).toEqual({ ...chosen, group });
    }
  }
  expect(regrouped([], chosen)).toBe(chosen);
  const upgrade = { kind: "upgrade", key: "vents 3" } as const;
  expect(regrouped(groups, upgrade)).toBe(upgrade);
});
