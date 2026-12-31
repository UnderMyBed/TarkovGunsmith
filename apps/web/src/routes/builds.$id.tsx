import { createFileRoute } from "@tanstack/react-router";
import { SavedBuildPage } from "../features/builds/saved-build-page.js";

export const Route = createFileRoute("/builds/$id")({ component: SavedBuildRoute });

function SavedBuildRoute() {
  const { id } = Route.useParams();
  // Keyed by id: nothing from one build's page carries over to another's.
  return <SavedBuildPage key={id} id={id} />;
}
