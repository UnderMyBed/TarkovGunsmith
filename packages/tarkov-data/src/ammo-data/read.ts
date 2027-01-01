import { z } from "zod";
import { stationSchema } from "../queries/crafts.js";
import type { CraftsDocument, HideoutDocument } from "../queries/documents.js";
import {
  describeIssues,
  untranslated,
  type Fail,
  type SnapshotDocuments,
} from "../snapshot/records.js";

/** The translated upstream documents the ammo data is built from. */
export interface AmmoDocuments extends SnapshotDocuments {
  readonly crafts: CraftsDocument;
  readonly hideout: HideoutDocument;
}

export const namedItemSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  shortName: z.string().min(1),
});

/** Parse one record, or report what is wrong with it and return `null`. */
export function read<T>(schema: z.ZodType<T>, raw: unknown, at: string, fail: Fail): T | null {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  fail(`${at}: ${describeIssues(parsed.error)}`);
  return null;
}

/** Each id's record through `make`, which runs once per id however often it is asked for. */
export function once<T>(make: (id: string) => T): (id: string) => T {
  const made = new Map<string, T>();
  return (id) => {
    if (!made.has(id)) made.set(id, make(id));
    return made.get(id) as T;
  };
}

/** The name of a hideout station, as shown. */
export function stationNames(hideout: HideoutDocument, fail: Fail): (id: string) => string {
  return once((id) => {
    const at = `hideout/${id}`;
    const station = read(stationSchema, hideout[id], at, fail);
    if (station !== null && /^hideout_area_\d+_name$/.test(station.name)) {
      fail(untranslated(at, "name"));
    }
    return station?.name ?? "";
  });
}
