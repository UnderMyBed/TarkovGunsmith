import { createFileRoute } from "@tanstack/react-router";
import { AmmoPage } from "../features/ammo/ammo-page.js";

export const Route = createFileRoute("/ammo")({
  /** `caliber`, by its id in the data, is the one to show. One that isn't there is ignored. */
  validateSearch: ({ caliber }: Record<string, unknown>): { caliber?: string } =>
    typeof caliber === "string" && caliber !== "" ? { caliber } : {},
  component: AmmoRoute,
});

function AmmoRoute() {
  return <AmmoPage caliber={Route.useSearch().caliber} />;
}
