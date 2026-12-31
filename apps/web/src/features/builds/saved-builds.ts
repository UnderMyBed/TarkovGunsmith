import { useSyncExternalStore } from "react";
import { z } from "zod";
import { Build, toBuildPayload, type AsidePart } from "@tarkov/data";
import type { Bought } from "../builder/buy/buy-plan.js";

/**
 * The player's builds, in this browser. Each is its own `localStorage` entry, so two tabs editing
 * two builds never write over each other. A build is stored with what only its editor keeps: its
 * locks, the parts set aside and what is ticked off its Buy list. A share link carries none of
 * those.
 */
const PREFIX = "tg:build:";

/** A stored value longer than this is not read. A real build is a few kilobytes. */
const MAX_CHARS = 64 * 1024;

/** More than any gun has slots: bounds every list a stored build holds. */
const MAX_PARTS = 256;

const id = z.string().min(1);
const partsRecord = z
  .record(id, id)
  .refine((r) => Object.keys(r).length <= MAX_PARTS, "too many parts");

export const boughtSchema = z.object({
  weaponId: id,
  presetId: id.nullable(),
  gun: z.boolean(),
  parts: z
    .record(id, z.number().int().min(1).max(MAX_PARTS))
    .refine((p) => Object.keys(p).length <= MAX_PARTS, "too many parts bought"),
});

/**
 * The build inside a stored entry. It keeps every part that has no place on its gun, however
 * many: the cap on those is a share link's, so they are checked here and the rest by `Build`.
 */
export const storedBuildSchema = z
  .object({ orphaned: z.array(id).max(MAX_PARTS), attachments: partsRecord })
  .passthrough()
  .transform(({ orphaned, ...rest }, ctx): Build => {
    const build = Build.safeParse({ ...rest, orphaned: [] });
    if (build.success && build.data.version !== 1) return { ...build.data, orphaned };
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: build.success ? "a v1 build" : (build.error.issues[0]?.message ?? "not a build"),
    });
    return z.NEVER;
  });

/** What is lost with an unreadable list is small next to the build, so those are dropped alone. */
const entrySchema = z.object({
  saved: z.literal(1),
  // As far as a date goes.
  updatedAt: z.number().int().min(0).max(8.64e15),
  build: storedBuildSchema,
  locked: z.array(id).max(MAX_PARTS).catch([]),
  aside: z
    .array(z.object({ path: id, itemId: id, under: partsRecord }))
    .max(1024)
    .catch([]),
  bought: boughtSchema.nullable().catch(null),
});

/** One of the player's builds, as stored. Its build may be of an older version. */
export interface SavedBuild {
  readonly id: string;
  /** When it last changed, in milliseconds. */
  readonly updatedAt: number;
  readonly build: Build;
  readonly locked: readonly string[];
  readonly aside: readonly AsidePart[];
  readonly bought: Bought | null;
}

/** What an editor writes: the build as it stands, and what only the editor keeps. */
export interface BuildEdit {
  readonly weaponId: string;
  readonly attachments: Readonly<Record<string, string>>;
  readonly orphaned: readonly string[];
  readonly name: string;
  readonly description: string;
  readonly locked: readonly string[];
  readonly aside: readonly AsidePart[];
  readonly bought: Bought | null;
}

export type StoredBuild = Omit<SavedBuild, "id">;

/** Reads one stored value; `null` when it is not a build this version can read. */
export function parseSavedBuild(id: string, raw: string): SavedBuild | null {
  if (raw.length > MAX_CHARS) return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  return checkEntry(id, json);
}

/** A build from elsewhere, such as a backup file, as it would come back once stored here. */
export function checkSavedBuild(id: string, json: unknown): SavedBuild | null {
  const build = checkEntry(id, json);
  return build === null ? null : parseSavedBuild(id, toStoredText(build));
}

function checkEntry(id: string, json: unknown): SavedBuild | null {
  const parsed = entrySchema.safeParse(json);
  if (!parsed.success) return null;
  const { updatedAt, build, locked, aside, bought } = parsed.data;
  return { id, updatedAt, build, locked, aside, bought };
}

/** The stored form of a build, which is also its form in a backup file. */
export function toEntry({ updatedAt, build, locked, aside, bought }: StoredBuild) {
  return { saved: 1 as const, updatedAt, build, locked, aside, bought };
}

/** What is stored for a build. A tray too long to be read back loses its oldest parts. */
function toStoredText(stored: StoredBuild): string {
  let { aside } = stored;
  for (;;) {
    const text = JSON.stringify(toEntry({ ...stored, aside }));
    if (text.length <= MAX_CHARS || aside.length === 0) return text;
    aside = aside.slice(0, Math.floor(aside.length * 0.8));
  }
}

const listeners = new Set<() => void>();
const changed = () => {
  for (const listener of listeners) listener();
};

/** An id for a new build. Only has to be unique in this browser. */
export function newBuildId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => (b % 36).toString(36)).join("");
}

/** The build stored under `id`; `null` when there is none, or it can't be read. */
export function readSavedBuild(id: string): SavedBuild | null {
  try {
    const raw = window.localStorage.getItem(PREFIX + id);
    return raw === null ? null : parseSavedBuild(id, raw);
  } catch {
    return null;
  }
}

/** Whether anything is stored under `id`, readable or not. */
export function isStored(id: string): boolean {
  try {
    return window.localStorage.getItem(PREFIX + id) !== null;
  } catch {
    return false;
  }
}

/**
 * Stores a build. `false` when it wouldn't be there to read again: the browser refuses it, its
 * storage being full or off, or it is more than {@link parseSavedBuild} reads.
 */
export function storeBuild(id: string, stored: StoredBuild): boolean {
  const text = toStoredText(stored);
  if (parseSavedBuild(id, text) === null) return false;
  try {
    window.localStorage.setItem(PREFIX + id, text);
  } catch {
    return false;
  }
  changed();
  return true;
}

/** Saves an editor's build under `id`, as changed now. `false` when the browser refuses. */
export function saveEdit(id: string, edit: BuildEdit, now: number = Date.now()): boolean {
  const { weaponId, attachments, orphaned, name, description, locked, aside, bought } = edit;
  const build = toBuildPayload(
    { weaponId, attachments: { ...attachments }, orphaned: [...orphaned] },
    { name, description, createdAt: new Date(now).toISOString() },
  );
  return storeBuild(id, { updatedAt: now, build, locked, aside, bought });
}

/** Starts a new build and gives its id, or `null` when the browser refuses to store it. */
export function createBuild(
  start: Pick<BuildEdit, "weaponId" | "attachments"> & Partial<BuildEdit>,
): string | null {
  const id = newBuildId();
  const blank = { orphaned: [], name: "", description: "", locked: [], aside: [], bought: null };
  return saveEdit(id, { ...blank, ...start }) ? id : null;
}

/** Removes a build from this browser. */
export function removeBuild(id: string): void {
  try {
    window.localStorage.removeItem(PREFIX + id);
  } catch {
    // Storage that can't be written held nothing to remove.
  }
  changed();
}

export interface SavedBuilds {
  /** Last changed first. */
  readonly builds: readonly SavedBuild[];
  /** How many stored builds this version can't read. They stay stored. */
  readonly unreadable: number;
}

let cached: { readonly raws: ReadonlyMap<string, string>; readonly value: SavedBuilds } | null =
  null;

function storedRaws(): Map<string, string> {
  const raws = new Map<string, string>();
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key?.startsWith(PREFIX)) raws.set(key, window.localStorage.getItem(key) ?? "");
    }
  } catch {
    // Storage that can't be read holds no builds.
  }
  return raws;
}

/** Every build in this browser. The same object until one of them changes. */
export function readSavedBuilds(): SavedBuilds {
  const raws = storedRaws();
  if (
    cached !== null &&
    cached.raws.size === raws.size &&
    [...raws].every(([key, raw]) => cached?.raws.get(key) === raw)
  ) {
    return cached.value;
  }
  const builds: SavedBuild[] = [];
  for (const [key, raw] of raws) {
    const build = parseSavedBuild(key.slice(PREFIX.length), raw);
    if (build !== null) builds.push(build);
  }
  builds.sort((a, b) => b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : 1));
  cached = { raws, value: { builds, unreadable: raws.size - builds.length } };
  return cached.value;
}

/** Calls `listener` on a change to the builds here or, by a `storage` event, in another tab. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** The player's builds, following every change to them. */
export function useSavedBuilds(): SavedBuilds {
  return useSyncExternalStore(subscribe, readSavedBuilds);
}

/** Calls `listener` when another tab changes or removes the build `id`. Returns the unsubscribe. */
export function onChangedElsewhere(id: string, listener: () => void): () => void {
  // The event fires only in the tabs that did not write.
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === PREFIX + id) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}
