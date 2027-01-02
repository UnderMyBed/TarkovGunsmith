import { readHideoutLog, setHideoutLog, type HideoutLog } from "@tarkov/data";

export const hasHideout = ({ levels, items }: HideoutLog) =>
  Object.keys(levels).length + Object.keys(items).length > 0;

/** The hideout as a file holds it; `null` when there is nothing in it. */
export function hideoutToSave(): HideoutLog | null {
  const { log, hasLog } = readHideoutLog();
  return hasLog ? log : null;
}

/**
 * Takes a file's hideout when the player has none. One that differs from theirs is offered: to use
 * it, store it with `setHideoutLog`.
 */
export function takeHideout(hideout: HideoutLog | null): {
  readonly took: boolean;
  readonly offer: HideoutLog | null;
} {
  const { log, hasLog } = readHideoutLog();
  if (hideout === null) return { took: false, offer: null };
  if (hasLog) return { took: false, offer: sameHideout(log, hideout) ? null : hideout };
  setHideoutLog(hideout);
  return { took: true, offer: null };
}

function sameHideout(a: HideoutLog, b: HideoutLog): boolean {
  const text = ({ levels, items }: HideoutLog) =>
    JSON.stringify([levels, items].map((part) => Object.entries(part).sort(byKey)));
  return text(a) === text(b);
}

const byKey = ([a]: [string, number], [b]: [string, number]) => (a < b ? -1 : 1);
