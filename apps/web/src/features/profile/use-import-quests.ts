import { useMemo } from "react";
import { useTasks, type ImportQuest } from "@tarkov/data";

/**
 * The quests a TarkovTracker import is read against.
 *
 * These are only the Builder's, which have no steps: once `useQuestData()` is here, this returns
 * its `data?.quests` and `error` as they are, and an import covers every quest and its steps.
 */
export function useImportQuests(): {
  quests: readonly ImportQuest[] | undefined;
  error: Error | null;
} {
  const { data, error } = useTasks();
  const quests = useMemo(
    () =>
      data?.flatMap((t) =>
        t.id === null ? [] : [{ id: t.id, slug: t.normalizedName, steps: [] }],
      ),
    [data],
  );
  return { quests, error };
}
