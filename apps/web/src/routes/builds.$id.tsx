import { createFileRoute } from "@tanstack/react-router";
import { SavedBuildPage } from "../features/builds/saved-build-page.js";

export const Route = createFileRoute("/builds/$id")({
  /**
   * `view=auto` opens Auto build; anything else is the build. `quest` opens its Quest check at that
   * quest, when it asks for this gun.
   */
  validateSearch: ({
    view,
    quest,
  }: Record<string, unknown>): { view?: "auto"; quest?: string } => ({
    ...(view === "auto" ? { view } : {}),
    ...(typeof quest === "string" && quest !== "" ? { quest } : {}),
  }),
  component: SavedBuildRoute,
});

function SavedBuildRoute() {
  const { id } = Route.useParams();
  const { view, quest } = Route.useSearch();
  // Keyed by id: nothing from one build's page carries over to another's.
  return <SavedBuildPage key={id} id={id} auto={view === "auto"} quest={quest} />;
}
