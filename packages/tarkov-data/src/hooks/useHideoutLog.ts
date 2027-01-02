import { useSyncExternalStore } from "react";
import {
  EMPTY_HIDEOUT_LOG,
  parseHideoutLog,
  toHideoutLog,
  type HideoutLog,
} from "../hideout-log/log.js";
import { hideoutEntry, unreadableHideoutLog } from "../hideout-log/store.js";

/** The player's hideout as every page reads it. */
export interface HideoutLogState {
  readonly log: HideoutLog;
  /** Whether the player has set a level or a count. */
  readonly hasLog: boolean;
  /** Whether the browser has it as it is here. `false` when a change only lasts as long as the page. */
  readonly isStored: boolean;
}

let cached: { readonly raw: string | null; readonly state: HideoutLogState } | null = null;

/** The hideout as stored now. The same object until that changes. */
export function readHideoutLog(): HideoutLogState {
  const raw = hideoutEntry.read();
  const isStored = hideoutEntry.isStored();
  if (cached?.raw === raw && cached.state.isStored === isStored) return cached.state;
  const log = parseHideoutLog(raw) ?? EMPTY_HIDEOUT_LOG;
  const hasLog = Object.keys(log.levels).length + Object.keys(log.items).length > 0;
  cached = { raw, state: { log, hasLog, isStored } };
  return cached.state;
}

/**
 * Sets the player's hideout. Work `next` out from {@link readHideoutLog} at the time of the change,
 * not from an earlier render: another tab may have changed it since.
 */
export function setHideoutLog(next: HideoutLog): void {
  const raw = JSON.stringify(toHideoutLog(next));
  if (unreadableHideoutLog() === "newer") hideoutEntry.hold(raw);
  else hideoutEntry.write(raw);
  hideoutEntry.changed();
}

/** The player's hideout, following every change to it, here and in other tabs. */
export function useHideoutLog(): HideoutLogState {
  return useSyncExternalStore(hideoutEntry.subscribe, readHideoutLog);
}
