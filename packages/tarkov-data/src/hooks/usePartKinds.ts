import { useQuery } from "@tanstack/react-query";
import { useBuilderData } from "../provider.js";
import type { PartKind } from "../queries/parts.js";

/**
 * The ids of every suppressor, foregrip, and light or laser, or `undefined` until the Builder
 * snapshot has loaded. The sets stay the same objects for the life of the page. Cached under
 * `["partKinds"]`.
 */
export function usePartKinds(): Readonly<Record<PartKind, ReadonlySet<string>>> | undefined {
  const source = useBuilderData();
  return useQuery({
    queryKey: ["partKinds"],
    queryFn: async () => {
      const { suppressor, foregrip, light } = (await source.snapshot()).kinds;
      return {
        suppressor: new Set(suppressor),
        foregrip: new Set(foregrip),
        light: new Set(light),
      };
    },
    staleTime: Infinity,
  }).data;
}
