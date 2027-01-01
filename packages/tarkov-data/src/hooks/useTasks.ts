import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import type { TaskListItem } from "../queries/tasks.js";
import { useBuilderData } from "../provider.js";

/**
 * The quests a profile can mark done, from the Builder snapshot: the ones that gate an offer
 * or a round, the Gunsmith quests, and the quests before those.
 * Cached under `["tasks"]`.
 */
export function useTasks(): UseQueryResult<TaskListItem[], Error> {
  const source = useBuilderData();
  return useQuery({
    queryKey: ["tasks"],
    queryFn: async () => [...(await source.snapshot()).tasks],
  });
}
