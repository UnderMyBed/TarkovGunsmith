import type { QuestData, QuestProgress } from "@tarkov/data";
import { isOtherSide } from "../quests/needs.js";
import { stepCount } from "../quests/steps.js";

/** An item the player's quests still want handed in, found in raid. */
export interface QuestNeed {
  readonly item: string;
  /** The hideout data doesn't have every item a quest asks for. */
  readonly name: string;
  readonly count: number;
  /** Oldest first, each once. */
  readonly quests: readonly {
    readonly slug: string;
    readonly name: string;
    readonly count: number;
  }[];
}

/** By item. */
export type QuestNeeds = ReadonlyMap<string, QuestNeed>;

export const NO_QUEST_NEEDS: QuestNeeds = new Map();

/**
 * What the player's active quests still need found in raid, where only one item will do. Nothing
 * while `data` isn't there.
 */
export function questNeeds(
  data: QuestData | null | undefined,
  progress: QuestProgress,
): QuestNeeds {
  if (data === null || data === undefined) return NO_QUEST_NEEDS;
  const needs = new Map<string, QuestNeed>();
  const ended = new Set([...progress.done, ...progress.failed]);
  const bySlug = new Map(data.quests.map((quest) => [quest.slug, quest]));
  for (const slug of new Set(progress.active)) {
    const quest = bySlug.get(slug);
    if (quest === undefined || ended.has(slug) || isOtherSide(progress, quest)) continue;
    const wanted = new Map<string, number>();
    for (const step of quest.steps) {
      const [item, ...others] = step.items;
      if (step.kind !== "handIn" || !step.foundInRaid || step.optional) continue;
      if (item === undefined || others.length > 0) continue;
      const left = step.count - stepCount(progress, step);
      if (left > 0) wanted.set(item, (wanted.get(item) ?? 0) + left);
    }
    for (const [item, count] of wanted) {
      const known = needs.get(item);
      needs.set(item, {
        item,
        name: (data.items[item]?.name ?? item).replace(/ Default$/, ""),
        count: count + (known?.count ?? 0),
        quests: [...(known?.quests ?? []), { slug, name: quest.name, count }],
      });
    }
  }
  return needs;
}
