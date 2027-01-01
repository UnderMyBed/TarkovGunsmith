import { FLEA_UNLOCK_LEVEL } from "../hooks/usePlayerProfile.js";
import type { QuestProgress } from "../hooks/useQuestProgress.js";
import type { Faction } from "../quest-log/log.js";
import type { RawProgression } from "./types.js";

/** What an import needs to know of a quest. The quest data's own quests are these. */
export interface ImportQuest {
  /** Upstream's id, which TarkovTracker uses too. */
  readonly id: string;
  readonly slug: string;
  /** Set when only that side is given the quest. */
  readonly faction: Faction | null;
  /** `ids` are the objectives a step stands for; its progress is stored under the last. */
  readonly steps: readonly { readonly ids: readonly string[]; readonly count: number }[];
}

/** A TarkovTracker progression in this site's terms. */
export interface ImportedProgress {
  /** Within `PlayerProfile.level`'s range: a level outside it would not be read back. */
  readonly level: number;
  /** Whether that level opens the flea market. */
  readonly flea: boolean;
  readonly faction: Faction;
  readonly done: readonly string[];
  readonly failed: readonly string[];
  /** Quests with something done that are neither. TarkovTracker doesn't say which are active. */
  readonly started: readonly string[];
  readonly progress: Readonly<Record<string, number>>;
}

/**
 * What started an import: the player pasting a token (`connect`), which asks for what it says to
 * be applied, or another import with the stored token, which catches up with it.
 */
export type SyncCause = "connect" | "resync";

/** Reads a progression against the quests we know. Ones we don't, and `invalid` entries, are skipped. */
export function mapProgression(
  raw: RawProgression,
  quests: readonly ImportQuest[],
): ImportedProgress {
  const entries = new Map(raw.tasksProgress.map((t) => [t.id, t]));
  const objectives = new Map(raw.taskObjectivesProgress.map((o) => [o.id, o]));
  const done: string[] = [];
  const failed: string[] = [];
  const started: string[] = [];
  const progress: Record<string, number> = {};

  for (const { id, slug, steps } of quests) {
    const entry = entries.get(id);
    if (entry?.invalid) continue;
    let some = false;
    for (const { ids, count } of steps) {
      const key = ids.at(-1);
      // Whichever of a step's objectives is further: all found and none handed over is still
      // nothing left to look for.
      const got = Math.max(
        0,
        ...ids.map((objective) => {
          const o = objectives.get(objective);
          if (o === undefined || o.invalid) return 0;
          return o.complete ? count : Math.min(count, Math.floor(o.count ?? 0));
        }),
      );
      if (key === undefined || got === 0) continue;
      progress[key] = got;
      some = true;
    }
    if (entry?.failed) failed.push(slug);
    else if (entry?.complete) done.push(slug);
    else if (some) started.push(slug);
  }

  return {
    flea: raw.playerLevel >= FLEA_UNLOCK_LEVEL,
    level: Math.min(99, Math.max(1, raw.playerLevel)),
    faction: raw.pmcFaction,
    done,
    failed,
    started,
    progress,
  };
}

const union = (a: readonly string[], b: readonly string[]) => [...new Set([...a, ...b])];
const without = (a: readonly string[], b: readonly string[]) => {
  const gone = new Set(b);
  return a.filter((slug) => !gone.has(slug));
};

/**
 * The player's quests with an import added. TarkovTracker settles the quests it has finished or
 * failed; nothing else of the player's is taken away, and of two step counts the further stays.
 */
export function mergeImport(mine: QuestProgress, theirs: ImportedProgress): QuestProgress {
  const done = union(without(mine.done, theirs.failed), theirs.done);
  const failed = union(without(mine.failed, theirs.done), theirs.failed);
  const progress = { ...mine.progress };
  for (const [step, count] of Object.entries(theirs.progress)) {
    progress[step] = Math.max(count, progress[step] ?? 0);
  }
  return {
    // TarkovTracker says USEC for a player who never chose, so one the player set here stays.
    faction: mine.faction ?? theirs.faction,
    active: without(union(mine.active, theirs.started), [...done, ...failed]),
    failed,
    progress,
    done,
  };
}
