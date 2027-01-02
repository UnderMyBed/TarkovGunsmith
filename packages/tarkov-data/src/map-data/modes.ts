import { read } from "../ammo-data/read.js";
import { untranslated, type Fail } from "../snapshot/records.js";
import {
  mapHeadSchema,
  mapSchema,
  namedSchema,
  nightMapSchema,
  type ModeDocument,
  type RawMap,
  type RawNight,
} from "./read.js";
import type { GameMode } from "./types.js";

/** The version of a map that the page shows, where it isn't upstream's map of that slug. */
const SHOWN_AS: Readonly<Record<string, string>> = { "ground-zero": "ground-zero-21" };
/** The night-time version of a map, by the slug of the map. */
const NIGHT: Readonly<Record<string, string>> = { factory: "night-factory" };

/** One mode's document, by what the page asks of it. */
export function modeReader(mode: GameMode, { document, texts }: ModeDocument, fail: Fail) {
  const heads = Object.entries(document.maps).flatMap(([id, raw]) => {
    const head = read(mapHeadSchema, raw, `maps/${mode}/${id}`, fail);
    return head === null ? [] : [head];
  });
  const shownAs = (slug: string) => SHOWN_AS[slug] ?? slug;
  const has = (slug: string) => heads.some((head) => head.normalizedName === slug);
  const rawOf = (slug: string): unknown => {
    const head = heads.find((one) => one.normalizedName === slug);
    if (head === undefined) fail(`maps/${mode}: no map is called ${slug}`);
    return head && document.maps[head.id];
  };
  return {
    texts,
    heads,
    /** Whether it has the map, and the map's night-time version where there is one. */
    hasMap: (slug: string): boolean =>
      has(shownAs(slug)) && (NIGHT[slug] === undefined || has(NIGHT[slug])),
    mobName: (id: string, at: string): string => {
      const mob = read(namedSchema, document.mobs[id], `${at}: mobs/${id}`, fail);
      if (mob !== null && !texts.has(mob.name)) fail(untranslated(`mobs/${id}`, "name"));
      return mob?.name ?? "";
    },
    map: (slug: string): RawMap | null => {
      const raw = rawOf(shownAs(slug));
      return raw === undefined ? null : read(mapSchema, raw, `maps/${mode}/${slug}`, fail);
    },
    night: (slug: string): RawNight | null => {
      const raw = NIGHT[slug] === undefined ? undefined : rawOf(NIGHT[slug]);
      if (raw === undefined) return null;
      return read(nightMapSchema, raw, `maps/${mode}/${NIGHT[slug]}`, fail);
    },
  };
}
export type ModeReader = ReturnType<typeof modeReader>;
