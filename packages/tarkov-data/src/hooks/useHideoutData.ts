import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import type { HideoutData } from "../hideout-data/types.js";
import { useBuilderData } from "../provider.js";

/**
 * Every station, craft and item of the hideout. Never stale within a page: new data ships with a
 * new deploy. Cached under `["hideoutData"]`. With `enabled: false`, nothing is fetched yet.
 */
export function useHideoutData({ enabled = true }: { enabled?: boolean } = {}): UseQueryResult<
  HideoutData,
  Error
> {
  const source = useBuilderData();
  return useQuery({
    queryKey: ["hideoutData"],
    queryFn: () => source.hideout(),
    staleTime: Infinity,
    enabled,
  });
}
