import { createFileRoute } from "@tanstack/react-router";
import { MapsPage } from "../features/maps/maps-page.js";

export const Route = createFileRoute("/maps")({
  /** `map` picks a map. One that isn't there is ignored. */
  validateSearch: ({ map }: Record<string, unknown>): { map?: string } =>
    typeof map === "string" && map !== "" ? { map } : {},
  component: MapsPage,
});
