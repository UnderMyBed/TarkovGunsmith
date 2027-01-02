import { upgradeEntry, type Entry, type ListGroup } from "./groups.js";
import type { Upgrade } from "./book.js";

/**
 * Where a station's row stays while its level is changed in the details under it, whatever group
 * its next level belongs in.
 */
export interface Pin {
  /** The group, as it was. `null` for a station with no row, which stays without one. */
  readonly group: ListGroup | null;
  /** The group's place among the groups, and the row's in the group. */
  readonly groupAt: number;
  readonly at: number;
  /** What the row is drawn by, so that it is the same row with another level in it. */
  readonly slot: string;
}

const slotOf = ({ slot, key }: Entry): string => slot ?? key;

/** The place an upgrade has now, to keep for the level that takes it over. */
export function pinOf(groups: readonly ListGroup[], key: string): Pin {
  for (const [groupAt, group] of groups.entries()) {
    const at = group.entries.findIndex((entry) => entry.kind === "upgrade" && entry.key === key);
    const entry = group.entries[at];
    if (entry !== undefined) return { group, groupAt, at, slot: slotOf(entry) };
  }
  return { group: null, groupAt: 0, at: 0, slot: "" };
}

const withCount = (group: ListGroup, entries: readonly Entry[]): ListGroup => ({
  ...group,
  entries,
  count: entries.length,
});

const insert = <T>(all: readonly T[], at: number, one: T): T[] => [
  ...all.slice(0, at),
  one,
  ...all.slice(at),
];

/** The groups with the row of `upgrade` where it is pinned, and nowhere else. */
export function pinned(
  groups: readonly ListGroup[],
  { group, groupAt, at, slot }: Pin,
  upgrade: Upgrade,
): readonly ListGroup[] {
  const entry = { ...upgradeEntry(upgrade), slot };
  const others = groups.map((one) =>
    withCount(
      one,
      one.entries
        .filter(({ kind, key }) => kind !== "upgrade" || key !== upgrade.key)
        // Two rows of one group can't be drawn by the same slot.
        .map((other) => (other.key === slot ? { ...other, slot: `${other.key} again` } : other)),
    ),
  );
  const isThere = others.some(({ id }) => id === group?.id);
  const all = group === null || isThere ? others : insert(others, groupAt, withCount(group, []));
  return all
    .map((one) => (one.id === group?.id ? withCount(one, insert(one.entries, at, entry)) : one))
    .filter(({ count }) => count > 0);
}
