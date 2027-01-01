import { useSyncExternalStore } from "react";
import type { QuestLog } from "../quest-log/log.js";
import { questLogEntry, readQuestLog, writeQuestLog } from "../quest-log/store.js";
import {
  profileEntry,
  readPlayerProfile,
  writeProfileAndLog,
  type PlayerProfileState,
} from "./usePlayerProfile.js";

/** Where the player is with their quests. */
export interface QuestProgress extends Pick<
  QuestLog,
  "faction" | "active" | "failed" | "progress"
> {
  /** Finished quests: the profile's `completedQuests`, whatever its mode, or the log's with none. */
  readonly done: readonly string[];
}

export interface QuestProgressState {
  readonly progress: QuestProgress;
  /** Whether the browser has it as it is here. `false` when a change only lasts as long as the page. */
  readonly isStored: boolean;
}

let cached: {
  readonly log: QuestLog;
  readonly player: PlayerProfileState;
  readonly state: QuestProgressState;
} | null = null;

/** The player's quests as stored now. The same object until something changes. */
export function readQuestProgress(): QuestProgressState {
  const log = readQuestLog();
  const player = readPlayerProfile();
  const isStored = player.isStored && questLogEntry.isStored();
  if (cached?.log === log && cached.player === player && cached.state.isStored === isStored) {
    return cached.state;
  }
  const { faction, progress, heldDone } = log;
  // With a profile, the log holds finished quests only when a tab from a version without one set
  // the profile. They count, and the next write moves them.
  const done = player.hasProfile
    ? [...new Set([...(player.profile.completedQuests ?? []), ...heldDone])]
    : heldDone;
  // A write the browser took half of can leave a quest in both places: finished wins.
  const finished = new Set(done);
  const active = log.active.filter((quest) => !finished.has(quest));
  const failed = log.failed.filter((quest) => !finished.has(quest));
  cached = {
    log,
    player,
    state: { progress: { faction, active, failed, progress, done }, isStored },
  };
  return cached.state;
}

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((slug, i) => slug === b[i]);

/**
 * Sets the player's quests. Work `next` out from {@link readQuestProgress} at the time of the
 * change, not from an earlier render: another tab may have changed them since.
 *
 * Finished quests go to the profile, or stay in the log with none: this never makes a profile.
 */
export function setQuestProgress(next: QuestProgress): void {
  const { profile, hasProfile, isStored } = readPlayerProfile();
  const done = [...new Set(next.done)];
  const { faction, active, failed, progress } = next;
  const log = { version: 1, faction, active, failed, progress, heldDone: [] } as const;
  if (!hasProfile) writeQuestLog({ ...log, heldDone: done });
  else if (isStored && sameList(done, profile.completedQuests ?? [])) writeQuestLog(log);
  else writeProfileAndLog({ ...profile, completedQuests: done }, log);
  profileEntry.changed();
  questLogEntry.changed();
}

function subscribe(listener: () => void): () => void {
  const stops = [profileEntry.subscribe(listener), questLogEntry.subscribe(listener)];
  return () => stops.forEach((stop) => stop());
}

/** The player's quests, following every change to them, here and in other tabs. */
export function useQuestProgress(): QuestProgressState {
  return useSyncExternalStore(subscribe, readQuestProgress);
}
