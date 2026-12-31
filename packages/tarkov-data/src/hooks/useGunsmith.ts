import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import { useBuilderData } from "../provider.js";
import type { BuilderSnapshot } from "../snapshot/types.js";

/** The quests that ask for a built gun, from the Builder snapshot. Cached under `["gunsmith"]`. */
export function useGunsmith(): UseQueryResult<BuilderSnapshot["gunsmith"], Error> {
  const source = useBuilderData();
  return useQuery({
    queryKey: ["gunsmith"],
    queryFn: async () => (await source.snapshot()).gunsmith,
  });
}
