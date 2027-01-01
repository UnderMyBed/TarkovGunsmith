import { createFileRoute } from "@tanstack/react-router";
import { SavedBuildPage } from "../features/builds/saved-build-page.js";

export const Route = createFileRoute("/builds/$id")({
  /** `view=auto` opens Auto build. Anything else is the build. */
  validateSearch: ({ view }: Record<string, unknown>): { view?: "auto" } =>
    view === "auto" ? { view } : {},
  component: SavedBuildRoute,
});

function SavedBuildRoute() {
  const { id } = Route.useParams();
  const { view } = Route.useSearch();
  // Keyed by id: nothing from one build's page carries over to another's.
  return <SavedBuildPage key={id} id={id} auto={view === "auto"} />;
}
