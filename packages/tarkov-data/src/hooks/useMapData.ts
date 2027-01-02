import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import type { MapData } from "../map-data/types.js";
import { useBuilderData } from "../provider.js";

/**
 * Every map, its ways out, bosses and locks in each mode, and where quest steps are done. Never
 * stale within a page: new data ships with a new deploy. Cached under `["mapData"]`. With
 * `enabled: false`, nothing is fetched yet.
 */
export function useMapData({ enabled = true }: { enabled?: boolean } = {}): UseQueryResult<
  MapData,
  Error
> {
  const source = useBuilderData();
  return useQuery({
    queryKey: ["mapData"],
    queryFn: () => source.maps(),
    staleTime: Infinity,
    enabled,
  });
}
