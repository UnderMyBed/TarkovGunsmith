import { ITEM_COUNT_CAP, type HideoutLog } from "@tarkov/data";

/** The log with `count` of an item, which can be more than any upgrade needs. */
export function setItemCount(log: HideoutLog, key: string, count: number): HideoutLog {
  const { [key]: _, ...others } = log.items;
  const kept = Number.isFinite(count)
    ? Math.max(0, Math.min(ITEM_COUNT_CAP, Math.trunc(count)))
    : 0;
  return { ...log, items: kept === 0 ? others : { ...others, [key]: kept } };
}

/** The count typed in a number field: "" and anything without a digit is 0. */
export const typedCount = (text: string): number => Number(text.replace(/\D/g, "") || 0);

/**
 * What each item's count was before its box was ticked, and before it was unticked, so that
 * ticking twice changes nothing. Kept until the item is counted or something is built.
 */
export type TickMemory = Readonly<
  Record<string, { readonly under?: number; readonly over?: number }>
>;

/** Ticks an item off at `need`, or unticks it. */
export function tickItem(
  log: HideoutLog,
  memory: TickMemory,
  key: string,
  need: number,
): { readonly log: HideoutLog; readonly memory: TickMemory } {
  const count = log.items[key] ?? 0;
  const { under = 0, over = 0 } = memory[key] ?? {};
  if (count >= need) {
    return {
      log: setItemCount(log, key, under < need ? under : 0),
      memory: { ...memory, [key]: { under, over: count } },
    };
  }
  return {
    log: setItemCount(log, key, Math.max(need, over)),
    memory: { ...memory, [key]: { under: count, over } },
  };
}
