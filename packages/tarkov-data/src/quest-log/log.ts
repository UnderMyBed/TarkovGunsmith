/** The side a player is on: some quests are only for one. */
export type Faction = "USEC" | "BEAR";

/**
 * What `tg:quest-log` holds. It names quests by slug and steps by the last of their objective ids,
 * and keeps the ones the game data doesn't have: they may be back with the next release.
 */
export interface QuestLog {
  readonly version: 1;
  readonly faction: Faction | null;
  /** Oldest first. */
  readonly active: readonly string[];
  readonly failed: readonly string[];
  /** How far along each step is. A step not started has no entry. */
  readonly progress: Readonly<Record<string, number>>;
  /** Finished quests while no profile is set. With one, its `completedQuests` has them. */
  readonly heldDone: readonly string[];
}

export const EMPTY_QUEST_LOG: QuestLog = {
  version: 1,
  faction: null,
  active: [],
  failed: [],
  progress: {},
  heldDone: [],
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function parseJson(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

const slugs = (value: unknown): string[] =>
  Array.isArray(value)
    ? [...new Set(value.filter((s): s is string => typeof s === "string" && s !== ""))]
    : [];

/**
 * The log in a parsed JSON value, or `null` when it isn't one. It reads what it can: one bad part,
 * or a list of any length, never costs the player the rest.
 */
export function toQuestLog(value: unknown): QuestLog | null {
  if (!isRecord(value) || value["version"] !== 1) return null;
  const { faction, active, failed, progress, heldDone } = value;
  return {
    version: 1,
    faction: faction === "USEC" || faction === "BEAR" ? faction : null,
    active: slugs(active),
    failed: slugs(failed),
    progress: Object.fromEntries(
      Object.entries(isRecord(progress) ? progress : {}).filter(
        (step): step is [string, number] => Number.isSafeInteger(step[1]) && Number(step[1]) > 0,
      ),
    ),
    heldDone: slugs(heldDone),
  };
}

/** The log in a stored string, or `null` when there is none this version can read. */
export function parseQuestLog(raw: string | null): QuestLog | null {
  return toQuestLog(parseJson(raw));
}

/** Whether a later version of the site wrote `raw`. Writing over it would lose what that added. */
export function isNewerQuestLog(raw: string | null): boolean {
  const value = parseJson(raw);
  return isRecord(value) && typeof value["version"] === "number" && value["version"] > 1;
}
