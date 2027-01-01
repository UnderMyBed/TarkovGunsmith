import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import type { QuestData } from "../quest-data/types.js";
import { useBuilderData } from "../provider.js";

/**
 * Every quest, its steps and what it needs and gives. Never stale within a page: new data ships
 * with a new deploy. Cached under `["questData"]`.
 */
export function useQuestData(): UseQueryResult<QuestData, Error> {
  const source = useBuilderData();
  return useQuery({
    queryKey: ["questData"],
    queryFn: () => source.quests(),
    staleTime: Infinity,
  });
}
