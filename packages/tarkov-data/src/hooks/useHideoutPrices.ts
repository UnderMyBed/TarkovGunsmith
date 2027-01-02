import { useQuery } from "@tanstack/react-query";
import type { UseQueryResult } from "@tanstack/react-query";
import type { LivePrices } from "../prices/fetch.js";
import { useBuilderData } from "../provider.js";
import { LIVE_PRICE_OPTIONS } from "./useLivePrices.js";

/**
 * Live prices for every item of the hideout data, and their age, cached under
 * `["hideoutPrices"]`. They are fetched, kept and retried as `useLivePrices`' are.
 */
export function useHideoutPrices(): UseQueryResult<LivePrices, Error> {
  const source = useBuilderData();
  return useQuery({
    queryKey: ["hideoutPrices"],
    queryFn: () => source.hideoutPrices(),
    ...LIVE_PRICE_OPTIONS,
  });
}
