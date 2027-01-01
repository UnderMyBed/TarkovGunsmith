import type { Quest, QuestProgress } from "@tarkov/data";
import { requirements } from "./book.js";
import { isOtherSide, type QuestInput } from "./needs.js";

export type QuestLists = Pick<QuestProgress, "active" | "failed" | "done">;

/** Where each quest of the player's lists is. */
export const places = ({ active, failed, done }: QuestLists) =>
  new Map([
    ...active.map((slug) => [slug, "active"] as const),
    ...failed.map((slug) => [slug, "failed"] as const),
    ...done.map((slug) => [slug, "done"] as const),
  ]);

/** What having some quests says about the ones before them. */
export interface Earlier {
  /** They had to be finished, and aren't marked so. Nearest first. */
  readonly done: readonly Quest[];
  /** They had to fail, and aren't marked so. */
  readonly failed: readonly Quest[];
  /** Only the players of their side had to finish them, and the player hasn't chosen one. */
  readonly sided: readonly Quest[];
  /** Whether there are others of which it can't be told. */
  readonly isPartial: boolean;
}

export function earlierQuests({ book, progress }: QuestInput, quests: readonly Quest[]): Earlier {
  const [sideOfAll, ...otherSides] = new Set(quests.flatMap((quest) => quest.faction ?? []));
  const faction = progress.faction ?? (otherSides.length === 0 ? (sideOfAll ?? null) : null);
  const was = places(progress);
  const walked = new Set(quests);
  const ends = new Map<Quest, "done" | "failed">();
  const [sided, untold] = [new Set<Quest>(), new Set<Quest>()];
  // A set also gives what is added to it while it is read.
  for (const quest of walked) {
    for (const { quest: slug, statuses } of requirements(book, quest)) {
      const before = book.bySlug.get(slug);
      if (before === undefined || quests.includes(before)) continue;
      if (isOtherSide({ ...progress, faction }, before)) continue;
      const only = statuses.every((status) => status === statuses[0]) ? statuses[0] : null;
      if (was.get(slug) === "done" && only !== "failed") continue;
      if (before.faction !== null && faction === null) {
        sided.add(before);
        continue;
      }
      walked.add(before);
      if (only === "complete" || only === "failed") {
        if (!ends.has(before)) ends.set(before, only === "complete" ? "done" : "failed");
      } else if (!statuses.some((status) => status === was.get(slug))) {
        untold.add(before);
      }
    }
  }
  const ending = (end: "done" | "failed") =>
    [...ends].flatMap(([quest, to]) => (to === end && was.get(quest.slug) !== end ? [quest] : []));
  return {
    done: ending("done"),
    failed: ending("failed"),
    sided: [...sided],
    isPartial: [...untold].some((quest) => !ends.has(quest)),
  };
}
