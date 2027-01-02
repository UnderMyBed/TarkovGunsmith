import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import { useBuilderData } from "../provider.js";
import type { SiteData } from "../site-data/types.js";

/**
 * How much the site holds, and its maps: a file of about a kilobyte. Never stale within a page: new
 * data ships with a new deploy. Cached under `["siteData"]`.
 */
export function useSiteData(): UseQueryResult<SiteData, Error> {
  const source = useBuilderData();
  return useQuery({
    queryKey: ["siteData"],
    queryFn: () => source.site(),
    staleTime: Infinity,
  });
}
