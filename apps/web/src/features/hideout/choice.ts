import type { Entry, ListGroup } from "./groups.js";

/** What the player opened, whose details show. */
export type Chosen =
  | { readonly kind: "upgrade"; readonly key: string }
  /** `need` is the key of the tile it was opened from, or `null` for a row. */
  | { readonly kind: "item"; readonly key: string; readonly need: string | null }
  /** The same craft can be in two groups, so this is the one it was opened in. */
  | { readonly kind: "craft"; readonly key: string; readonly group: string };

type Named = Pick<Entry, "kind" | "key">;

/** Ids of what focus can go to, besides the rows. */
export const NEXT_ID = "hideout-next";
export const WAY_ID = "hideout-way";
export const LOOSE_ID = "hideout-loose";
export const SIDE_ID = "hideout-side";

/** The id of the button of a station's own level, on Your levels. */
export const levelId = (slug: string): string => `hideout-level-${slug}`;

/** The id of a row's button. Only a craft's depends on its group. */
export const rowId = (group: string, { kind, key }: Named): string =>
  `hideout-${kind}-${kind === "craft" ? `${group}-` : ""}${key.replaceAll(" ", "-")}`;

/** Whether `entry` in the group `group` is the row that was opened. */
export const isChosen = (chosen: Chosen | null, group: string, { kind, key }: Named): boolean =>
  chosen !== null &&
  chosen.kind === kind &&
  chosen.key === key &&
  (chosen.kind !== "craft" || chosen.group === group);

/** The same, in a group that has it now: a craft can change groups when prices arrive. */
export function regrouped(groups: readonly ListGroup[], chosen: Chosen): Chosen {
  if (chosen.kind !== "craft") return chosen;
  const isThere = groups.some(({ id, entries }) =>
    entries.some((entry) => isChosen(chosen, id, entry)),
  );
  const row = isThere ? null : findRow(groups, chosen);
  return row === null ? chosen : { ...chosen, group: row.group };
}

/** The first group a row is in, and how many rows come before it. */
export function findRow(
  groups: readonly ListGroup[],
  { kind, key }: Named,
): { readonly group: string; readonly at: number } | null {
  let before = 0;
  for (const { id, entries } of groups) {
    const index = entries.findIndex((entry) => entry.kind === kind && entry.key === key);
    if (index >= 0) return { group: id, at: before + index };
    before += entries.length;
  }
  return null;
}
