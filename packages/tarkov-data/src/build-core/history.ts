/** How many changes undo can step back through. */
export const UNDO_STEPS = 100;

/** A value and the ones before it, oldest first. */
export interface History<T> {
  readonly present: T;
  readonly past: readonly T[];
}

export function startHistory<T>(present: T): History<T> {
  return { present, past: [] };
}

/** `next` as the present, keeping what it replaces. The same value again records nothing. */
export function record<T>(history: History<T>, next: T): History<T> {
  if (Object.is(next, history.present)) return history;
  return { present: next, past: [...history.past, history.present].slice(-UNDO_STEPS) };
}

export function canUndo<T>(history: History<T>): boolean {
  return history.past.length > 0;
}

/** One step back; the same history when there is nothing to undo. */
export function undo<T>(history: History<T>): History<T> {
  if (!canUndo(history)) return history;
  return { present: history.past.at(-1)!, past: history.past.slice(0, -1) };
}
