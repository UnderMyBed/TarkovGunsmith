import { z } from "zod";
import { PlayerProfile } from "@tarkov/data";
import {
  checkSavedBuild,
  isStored,
  readSavedBuild,
  readSavedBuilds,
  storeBuild,
  toEntry,
  type SavedBuild,
} from "./saved-builds.js";

/** What a backup file holds: the profile, `null` when none was set, and every build. */
export interface Backup {
  readonly profile: PlayerProfile | null;
  readonly builds: readonly SavedBuild[];
  /** Builds in the file this version can't read. */
  readonly unreadable: number;
}

const fileSchema = z.object({
  tarkovGunsmithBackup: z.literal(1),
  profile: PlayerProfile.nullable(),
  builds: z.array(z.object({ id: z.string().regex(/^[\w-]{1,64}$/) }).passthrough()),
});

/** The backup file's text. The TarkovTracker token is not in it: it is a key to an account. */
export function writeBackup(profile: PlayerProfile | null, savedAt: Date = new Date()): string {
  const builds = readSavedBuilds().builds.map((b) => ({ id: b.id, ...toEntry(b) }));
  return JSON.stringify(
    { tarkovGunsmithBackup: 1, savedAt: savedAt.toISOString(), profile, builds },
    null,
    1,
  );
}

/** Reads a backup file; `null` when the text is not one. */
export function readBackup(text: string): Backup | null {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  const file = fileSchema.safeParse(json);
  if (!file.success) return null;
  const builds = file.data.builds
    .map((entry) => checkSavedBuild(entry.id, entry))
    .filter((b) => b !== null);
  return {
    profile: file.data.profile,
    builds,
    unreadable: file.data.builds.length - builds.length,
  };
}

export interface AddedBuilds {
  readonly added: number;
  /** Already here, exactly as in the file. */
  readonly same: number;
  /** The browser refused to store them. */
  readonly refused: number;
}

/**
 * Adds a backup's builds to the ones here. Nothing here is changed: a build that differs from the
 * one with its id is added beside it, and loading the same file again adds nothing twice.
 */
export function addBuilds(builds: readonly SavedBuild[]): AddedBuilds {
  let added = 0;
  let same = 0;
  let refused = 0;
  for (const build of builds) {
    const id = freeId(build);
    if (id === null) same++;
    else if (storeBuild(id, build)) added++;
    else refused++;
  }
  return { added, same, refused };
}

/** The id to add `build` under: its own, or that with a number; `null` when it is already here. */
function freeId(build: SavedBuild): string | null {
  for (let n = 1; ; n++) {
    const id = n === 1 ? build.id : `${build.id}-${n}`;
    if (!isStored(id)) return id;
    const here = readSavedBuild(id);
    if (here !== null && sameBuild(here, build)) return null;
  }
}

/** Whether two builds hold the same things, whenever each last changed. */
function sameBuild(a: SavedBuild, b: SavedBuild): boolean {
  return comparable(a) === comparable(b);
}

function comparable({ build, locked, aside, bought }: SavedBuild): string {
  const { createdAt: _, ...rest } = build;
  return JSON.stringify([rest, locked, aside, bought], (_key, value: unknown) =>
    // Key order says nothing about a record.
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([x], [y]) => (x < y ? -1 : 1)))
      : value,
  );
}
