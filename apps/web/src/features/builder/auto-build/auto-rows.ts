import { visibleSlots, type ItemAvailability, type WeaponTree } from "@tarkov/data";
import { listNames, slotTitles } from "../bench/areas.js";
import { zonesOf } from "../bench/zones.js";
import { traderLabel } from "../where-to-get.js";

/** One part of a build Auto build found. */
export interface PartRow {
  readonly path: string;
  readonly itemId: string;
  /** What its slot is called, as a noun: "front sight". */
  readonly slot: string;
  /** On your build already, in the version of the gun the price buys, or bought by itself. */
  readonly from: "yours" | "gun" | "shop";
  readonly availability: ItemAvailability;
}

/**
 * Every part of `build` in the order the board shows them. `withGun` is how many of each part the
 * gun comes with. Parts are counted by item: a second copy of one you have once is new.
 */
export function partRows(
  tree: WeaponTree,
  yours: Readonly<Record<string, string>>,
  build: Readonly<Record<string, string>>,
  withGun: ReadonlyMap<string, number>,
  availabilityOf: (itemId: string) => ItemAvailability,
): readonly PartRow[] {
  const slots = visibleSlots(tree, build);
  const titles = slotTitles(slots);
  const have = new Map<string, number>();
  for (const id of Object.values(yours)) have.set(id, (have.get(id) ?? 0) + 1);
  const left = new Map(withGun);
  const take = (from: Map<string, number>, id: string) => {
    const count = from.get(id) ?? 0;
    from.set(id, count - 1);
    return count > 0;
  };
  return zonesOf(slots.map(({ path }) => ({ path, fitted: build[path] !== undefined })))
    .flatMap((zone) => zone.slots)
    .filter((slot) => slot.fitted)
    .map(({ path }) => {
      const itemId = build[path]!;
      // A copy that is yours already uses up one the gun brings.
      const comes = take(left, itemId);
      return {
        path,
        itemId,
        slot: (titles.get(path) ?? "part").replace(/ \d+$/, "").toLowerCase(),
        from: take(have, itemId) ? "yours" : comes ? "gun" : "shop",
        availability: availabilityOf(itemId),
      };
    });
}

/** "15 new parts. Needs Mechanic LL4, Peacekeeper LL3 and the flea market." */
export function newPartsLine(rows: readonly PartRow[]): string {
  const fresh = rows.filter((r) => r.from !== "yours");
  if (fresh.length === 0) return "No new parts.";
  const levels = new Map<string, number>();
  let flea = false;
  for (const { from, availability: a } of fresh) {
    if (from !== "shop") continue;
    if ("minLevel" in a) {
      const level = Math.max(levels.get(a.traderNormalizedName) ?? 0, a.minLevel);
      levels.set(a.traderNormalizedName, level);
    } else if (a.available || a.reason.startsWith("flea")) flea = true;
  }
  const needs = [
    ...[...levels]
      .sort((a, b) => b[1] - a[1])
      .map(([trader, level]) => `${traderLabel(trader)} LL${level}`),
    ...(flea ? ["the flea market"] : []),
  ];
  return `${fresh.length} new ${fresh.length === 1 ? "part" : "parts"}.${needs.length === 0 ? "" : ` Needs ${listNames(needs)}.`}`;
}
