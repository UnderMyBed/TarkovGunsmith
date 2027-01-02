import { read } from "../ammo-data/read.js";
import { mergedSlug } from "../quest-data/maps.js";
import { isRecord, type Fail } from "../snapshot/records.js";
import { projector, type Position } from "./project.js";
import { placedStepSchema } from "./read.js";
import type { MapData } from "./types.js";

/** Versions of a map that repeat the positions of the one the page shows. */
const REPEATS: ReadonlySet<string> = new Set([
  "night-factory",
  "ground-zero",
  "ground-zero-tutorial",
  "the-lab-dark",
]);

/** Spots of one step nearer than this, in metres, are one. */
const ONE_PLACE_METRES = 14;

const metresApart = (a: Position, b: Position): number =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Where every quest's steps are done, by objective id. `slugById` is of every map upstream has. */
export function readPlaces(
  tasks: Readonly<Record<string, unknown>>,
  slugById: ReadonlyMap<string, string>,
  fail: Fail,
): MapData["places"] {
  const places: Record<string, MapData["places"][string]> = {};
  const readStep = (raw: unknown, at: string) => {
    const step = read(placedStepSchema, raw, at, fail);
    if (step === null) return;
    const kept: { map: string; position: Position }[] = [];
    const found = [
      ...step.zones,
      ...step.possibleLocations.flatMap(({ map, positions }) =>
        positions.map((position) => ({ map, position })),
      ),
    ];
    for (const { map: id, position } of found) {
      const slug = slugById.get(id);
      if (slug === undefined) {
        fail(`${at}: map ${id} is not in the maps document`);
        continue;
      }
      if (REPEATS.has(slug)) continue;
      const map = mergedSlug(slug);
      const isKept = kept.some(
        (other) => other.map === map && metresApart(other.position, position) < ONE_PLACE_METRES,
      );
      if (!isKept) kept.push({ map, position });
    }
    if (kept.length === 0) return;
    places[step.id] = kept.map(({ map, position }) => ({ map, ...projector(map).spot(position) }));
  };
  for (const [id, task] of Object.entries(tasks)) {
    const steps = isRecord(task) ? task["objectives"] : undefined;
    if (!Array.isArray(steps)) fail(`tasks/${id}: expected an objectives list`);
    else steps.forEach((step, index) => readStep(step, `tasks/${id}: objectives[${index}]`));
  }
  return places;
}
