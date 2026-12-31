import { z } from "zod";
import { Build } from "@tarkov/data";

/** One side of a comparison: one of the player's builds, read as it stands, or any other build. */
export type CompareSide = { readonly saved: string } | { readonly build: Build };

export interface CompareSides {
  readonly left: CompareSide | null;
  readonly right: CompareSide | null;
}

/** Kept for the tab, so a reload or a trip to the editor and back shows the same two builds. */
const KEY = "tg:compare";

const sideSchema = z
  .union([z.object({ saved: z.string().min(1) }), z.object({ build: Build })])
  .nullable()
  .catch(null);
const sidesSchema = z.object({ left: sideSchema, right: sideSchema });

const NONE: CompareSides = { left: null, right: null };

/** What this tab last compared. */
export function readSides(): CompareSides {
  try {
    const sides = sidesSchema.safeParse(JSON.parse(window.sessionStorage.getItem(KEY) ?? "{}"));
    return sides.success ? sides.data : NONE;
  } catch {
    return NONE;
  }
}

/** Sets what `/builder/compare` shows in this tab. */
export function writeSides(sides: CompareSides): void {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(sides));
  } catch {
    // Storage is full or off: the page then opens with nothing picked.
  }
}
