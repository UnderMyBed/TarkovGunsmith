import { z } from "zod";
import {
  PlayerProfile,
  readPlayerProfile,
  readQuestProgress,
  setPlayerProfile,
  setQuestProgress,
  toHideoutLog,
  toQuestLog,
  type HideoutLog,
  type QuestLog,
  type QuestProgress,
} from "@tarkov/data";
import { hasHideout, hideoutToSave } from "./hideout-backup.js";
import {
  checkSavedBuild,
  isStored,
  readSavedBuild,
  readSavedBuilds,
  storeBuild,
  toEntry,
  type SavedBuild,
} from "./saved-builds.js";

/** What a backup file holds: the profile, `null` when none was set, the quests, hideout and builds. */
export interface Backup {
  readonly profile: PlayerProfile | null;
  /** `null` when the file has none, as one from before it held quests does. */
  readonly quests: QuestProgress | null;
  /** Whether the file has quests this version can't read. */
  readonly questsUnreadable: boolean;
  /** `null` when the file has none, or nothing in it. */
  readonly hideout: HideoutLog | null;
  /** Whether the file has a hideout this version can't read. */
  readonly hideoutUnreadable: boolean;
  readonly builds: readonly SavedBuild[];
  /** Builds in the file this version can't read. */
  readonly unreadable: number;
}

const fileSchema = z.object({
  tarkovGunsmithBackup: z.literal(1),
  profile: PlayerProfile.nullable(),
  quests: z.unknown().optional(),
  hideout: z.unknown().optional(),
  builds: z.array(z.object({ id: z.string().regex(/^[\w-]{1,64}$/) }).passthrough()),
});

/** Whether there are any quests in it, under way, failed or finished. */
export const hasQuests = ({ active, failed, progress, done }: QuestProgress) =>
  active.length + failed.length + done.length + Object.keys(progress).length > 0;

const without = (list: readonly string[], ...taken: (readonly string[])[]) => {
  const gone = new Set(taken.flat());
  return list.filter((slug) => !gone.has(slug));
};
const union = (...lists: (readonly string[])[]) => [...new Set(lists.flat())];

/** The quest log as a file holds it beside `profile`; `null` when there is nothing in it. */
export function questsToSave(profile: PlayerProfile | null): QuestLog | null {
  const { progress } = readQuestProgress();
  const { done, ...lists } = progress;
  if (!hasQuests(progress) && lists.faction === null) return null;
  return { version: 1, ...lists, heldDone: without(done, profile?.completedQuests ?? []) };
}

/** The backup file's text. The TarkovTracker token is not in it: it is a key to an account. */
export function writeBackup(profile: PlayerProfile | null, savedAt: Date = new Date()): string {
  const builds = readSavedBuilds().builds.map((b) => ({ id: b.id, ...toEntry(b) }));
  return JSON.stringify(
    {
      tarkovGunsmithBackup: 1,
      savedAt: savedAt.toISOString(),
      profile,
      quests: questsToSave(profile),
      hideout: hideoutToSave(),
      builds,
    },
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
  const { profile } = file.data;
  const log = toQuestLog(file.data.quests);
  const hideout = toHideoutLog(file.data.hideout);
  return {
    profile,
    quests: log && {
      faction: log.faction,
      active: log.active,
      failed: log.failed,
      progress: log.progress,
      done: union(profile?.completedQuests ?? [], log.heldDone),
    },
    questsUnreadable: log === null && (file.data.quests ?? null) !== null,
    hideout: hideout !== null && hasHideout(hideout) ? hideout : null,
    hideoutUnreadable: hideout === null && (file.data.hideout ?? null) !== null,
    builds,
    unreadable: file.data.builds.length - builds.length,
  };
}

/** What a file has that would take the place of the player's own. */
export type Offer =
  | { readonly profile: PlayerProfile; readonly quests: QuestProgress | null }
  | { readonly profile: null; readonly quests: QuestProgress };

export interface TakenProgress {
  /** What the player now has from the file. */
  readonly took: { readonly profile: boolean; readonly quests: boolean };
  /** The rest, which is theirs to decide on with {@link replaceProgress}. */
  readonly offer: Offer | null;
}

/**
 * Takes the profile and quests of a file as far as the player has none. What it takes is added:
 * the player's own stay, but one the file has finished is finished.
 */
export function takeProgress({ profile, quests }: Backup): TakenProgress {
  const here = readPlayerProfile();
  const mine = readQuestProgress().progress;
  const listed = quests !== null && hasQuests(quests) ? quests : null;
  const offer = (rest: Offer | null): TakenProgress => ({
    took: {
      profile: profile !== null && !here.hasProfile,
      quests: !sameQuests(mine, readQuestProgress().progress),
    },
    offer: rest,
  });

  if (profile !== null && here.hasProfile) {
    const listsNone = listed === null && (profile.completedQuests ?? []).length === 0;
    // A file with no quests changes none, so they are no difference to ask about.
    const compared = listsNone ? { ...profile, completedQuests: [...mine.done] } : profile;
    const own = { ...here.profile, completedQuests: [...mine.done] };
    if (!sameProfile(compared, own)) return offer({ profile, quests: listed });
  }
  if (profile !== null && !here.hasProfile) setPlayerProfile(profile);

  const now = readQuestProgress().progress;
  const faction = now.faction ?? quests?.faction ?? null;
  if (listed === null) {
    if (faction !== now.faction) setQuestProgress({ ...now, faction });
    return offer(null);
  }
  if (sameQuests(now, listed) && now.faction === listed.faction) return offer(null);
  const hasLists = hasQuests({ ...now, done: [] }) || now.faction !== null;
  const adds = now.done.length === 0 || without(listed.done, now.done).length === 0;
  if (hasLists || !adds) return offer({ profile: null, quests: listed });
  setQuestProgress({ ...listed, done: union(now.done, listed.done) });
  return offer(null);
}

/** Puts a file's profile and quests in place of the player's. Where it lists none, theirs stay. */
export function replaceProgress({ profile, quests }: Offer): void {
  const mine = readQuestProgress().progress;
  const finished = profile?.completedQuests ?? [];
  const next = quests ?? { ...mine, done: finished.length > 0 ? finished : mine.done };
  if (profile !== null) setPlayerProfile({ ...profile, completedQuests: [...next.done] });
  setQuestProgress(next);
}

const sorted = (list: readonly string[] = []) => [...list].sort();

function sameProfile(a: PlayerProfile, b: PlayerProfile): boolean {
  const text = (p: PlayerProfile) =>
    JSON.stringify({ ...p, completedQuests: sorted(p.completedQuests) });
  return text(a) === text(b);
}

function sameQuests(a: QuestProgress, b: QuestProgress): boolean {
  const text = ({ active, failed, progress, done }: QuestProgress) =>
    JSON.stringify([
      sorted(active),
      sorted(failed),
      sorted(done),
      sorted(Object.entries(progress).map(([step, count]) => `${step} ${count}`)),
    ]);
  return text(a) === text(b);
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
