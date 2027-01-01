import { areaOf, parentPath, slotKind, type Area } from "./areas.js";

/** A group of parts on the board, placed where it sits on a gun pointing left. */
export interface Zone {
  readonly name: string;
  readonly areas: readonly Area[];
}

/** The sights run along the top; the rest go from the muzzle to the stock. */
export const ZONES: readonly Zone[] = [
  { name: "Sights", areas: ["Sights"] },
  { name: "Barrel", areas: ["Barrel"] },
  { name: "Handguard and lights", areas: ["Handguard", "Lights"] },
  { name: "Body", areas: ["Body"] },
  { name: "Stock", areas: ["Stock"] },
];

export interface ZoneSlot {
  readonly path: string;
  readonly fitted: boolean;
}

export interface FilledZone<S extends ZoneSlot> {
  readonly name: string;
  readonly slots: readonly S[];
}

const depth = (path: string): number => {
  const parent = parentPath(path);
  return parent === null ? 0 : 1 + depth(parent);
};
const isMuzzle = (path: string) => slotKind(path).startsWith("mod_muzzle");

/**
 * The slots by zone, in the order the board shows them: what is fitted, then what is open. The
 * muzzle comes before the barrel, whatever screws onto it first. Zones with no slots are left out.
 */
export function zonesOf<S extends ZoneSlot>(slots: readonly S[]): readonly FilledZone<S>[] {
  return ZONES.map(({ name, areas }) => {
    const own = slots.filter((s) => areas.includes(areaOf(s.path)));
    const muzzles = own
      .filter((s) => isMuzzle(s.path))
      .sort((a, b) => depth(b.path) - depth(a.path));
    const ordered = [...muzzles, ...own.filter((s) => !isMuzzle(s.path))];
    return {
      name,
      slots: [...ordered.filter((s) => s.fitted), ...ordered.filter((s) => !s.fitted)],
    };
  }).filter((zone) => zone.slots.length > 0);
}

/** The space between tiles, and between zones, in px. */
export const TILE_GAP = 8;
export const ZONE_GAP = 10;
/** A zone's padding and border, both sides together. */
const ZONE_FRAME = 24;

/** How wide a zone is that holds `columns` tiles side by side. */
export const zoneWidth = (columns: number, tile: number): number =>
  columns * (tile + TILE_GAP) - TILE_GAP + ZONE_FRAME;

/**
 * How many tile columns each zone of the row gets in `width`, so the tallest zone is as short as it
 * can be. `null` when the zones have no room side by side, and are stacked.
 */
export function shareColumns(
  counts: readonly number[],
  width: number,
  tile: number,
): readonly number[] | null {
  const frames = counts.length * (ZONE_FRAME - TILE_GAP) + (counts.length - 1) * ZONE_GAP;
  let free = Math.floor((width - frames) / (tile + TILE_GAP)) - counts.length;
  // One column each and nothing to spare makes towers a tile wide.
  if (free < 1) return null;
  const columns = counts.map(() => 1);
  const rows = (i: number) => counts[i]! / columns[i]!;
  for (; free > 0; free--) {
    let tallest = 0;
    for (let i = 1; i < counts.length; i++) {
      const taller = Math.ceil(rows(i)) - Math.ceil(rows(tallest));
      if (taller > 0 || (taller === 0 && rows(i) > rows(tallest))) tallest = i;
    }
    if (rows(tallest) <= 1) break;
    columns[tallest]!++;
  }
  return columns;
}
