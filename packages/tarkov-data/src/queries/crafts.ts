import { z } from "zod";
import { barterItemSchema } from "./barters.js";

/**
 * One hideout craft, as `json.tarkov.dev/regular/crafts` sends it (`data` is an array).
 *
 * `station` and `taskUnlock` are bare ids, and `taskUnlock` is absent when no quest opens the
 * craft. A required item with `attributes.tool` is handed back when the craft is done.
 */
export const craftSchema = z.object({
  id: z.string(),
  station: z.string(),
  level: z.number().int(),
  taskUnlock: z.string().nullish(),
  requiredItems: z.array(barterItemSchema),
  productItem: barterItemSchema,
});

/** One station of `json.tarkov.dev/regular/hideout`, whose `data` is an id-keyed map. */
export const stationSchema = z.object({ name: z.string().min(1) });
