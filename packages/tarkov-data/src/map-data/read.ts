import { z } from "zod";
import { TarkovApiError, type TranslatingClient } from "../client.js";
import type { GameMode } from "./types.js";

/** What upstream calls each mode in its addresses. */
export const MODE_PATHS: Readonly<Record<GameMode, string>> = {
  pvp: "regular",
  pve: "pve",
  season: "pvp-season",
};

/** One mode's maps document, translated. */
export interface MapsDocument {
  readonly maps: Record<string, unknown>;
  readonly mobs: Record<string, unknown>;
  readonly lootContainers: Record<string, unknown>;
}

export interface ModeDocument {
  readonly document: MapsDocument;
  /** Every text of its translations. A name that isn't one of them is still a key. */
  readonly texts: ReadonlySet<string>;
}
export interface MapDocuments {
  readonly pvp: ModeDocument;
  readonly pve: ModeDocument;
  /** `null` between seasons, when upstream has no such document. */
  readonly season: ModeDocument | null;
}

/** Fetch every mode's maps. `clientOf` gives a client of the mode's own documents. */
export async function fetchMapDocuments(
  clientOf: (mode: GameMode) => TranslatingClient,
): Promise<MapDocuments> {
  const fetchMode = async (mode: GameMode): Promise<ModeDocument> => {
    const client = clientOf(mode);
    const document = await client.fetchResource<MapsDocument>("maps");
    return { document, texts: await client.fetchTexts("maps") };
  };
  const isGone = (error: unknown): boolean =>
    error instanceof TarkovApiError && error.resource === "maps" && error.status === 404;
  const [pvp, pve, season] = await Promise.all([
    fetchMode("pvp"),
    fetchMode("pve"),
    fetchMode("season").catch((error: unknown) => {
      if (isGone(error)) return null;
      throw error;
    }),
  ]);
  return { pvp, pve, season };
}

const position = z.object({ x: z.number(), y: z.number(), z: z.number() });
const chance = z.number().min(0).max(1);
const minutes = z.number().int().positive();
const ids = z.array(z.string());

/** What is read of every map, also of one that is only another version. */
export const mapHeadSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  normalizedName: z.string().min(1),
});

const bosses = z.array(
  z.object({
    mob: z.string(),
    spawnChance: chance,
    spawnTime: z.number(),
    spawnTrigger: z.string().nullable(),
    spawnLocations: z.array(
      z.object({ name: z.string(), chance, positions: z.array(position).nullable() }),
    ),
  }),
);
export type RawBoss = z.infer<typeof bosses>[number];

/** Night-time Factory, of which only the bosses are read. */
export const nightMapSchema = z.object({ raidDuration: minutes, bosses });
export type RawNight = z.infer<typeof nightMapSchema>;

export const mapSchema = mapHeadSchema.extend({
  raidDuration: minutes,
  players: z.string().nullable(),
  accessKeys: ids,
  extracts: z.array(
    z.object({
      id: z.string().min(8),
      name: z.string().min(1),
      faction: z.enum(["pmc", "scav", "shared"]),
      switches: ids,
      position,
      transferItem: z.object({ item: z.string(), count: z.number().int().positive() }).nullish(),
    }),
  ),
  transits: z.array(z.object({ map: z.string(), position })),
  switches: z.array(
    z.object({
      id: z.string(),
      // `false` when nothing has to be used before it.
      activatedBy: z.union([z.string(), z.literal(false)]),
      activates: z.array(z.object({ extract: z.string().optional() })),
      position,
    }),
  ),
  locks: z.array(z.object({ key: z.string().nullable(), position })),
  lootContainers: z.array(z.object({ lootContainer: z.string(), position })),
  bosses,
});
export type RawMap = z.infer<typeof mapSchema>;
export type RawExit = RawMap["extracts"][number];

/** A mob: what it is called. */
export const namedSchema = z.object({ name: z.string().min(1) });

/** Where an objective of a quest is done. */
export const placedStepSchema = z.object({
  id: z.string(),
  zones: z.array(z.object({ map: z.string(), position })).default([]),
  possibleLocations: z
    .array(z.object({ map: z.string(), positions: z.array(position) }))
    .default([]),
});
