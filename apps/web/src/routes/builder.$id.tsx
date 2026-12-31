import { createFileRoute } from "@tanstack/react-router";
import { SharedBuildPage } from "../features/builder/shared-build-page.js";

export const Route = createFileRoute("/builder/$id")({ component: SharedBuildRoute });

function SharedBuildRoute() {
  const { id } = Route.useParams();
  // Keyed by id: nothing from one shared build's page carries over to another's.
  return <SharedBuildPage key={id} id={id} />;
}
