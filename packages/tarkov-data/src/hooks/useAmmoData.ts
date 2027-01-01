import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import type { AmmoData } from "../ammo-data/types.js";
import { useBuilderData } from "../provider.js";

/**
 * Every round and how to get it, and the armor and guns to check it against. Never stale within
 * a page: new data ships with a new deploy. Cached under `["ammoData"]`.
 */
export function useAmmoData(): UseQueryResult<AmmoData, Error> {
  const source = useBuilderData();
  return useQuery({
    queryKey: ["ammoData"],
    queryFn: () => source.ammo(),
    staleTime: Infinity,
  });
}
