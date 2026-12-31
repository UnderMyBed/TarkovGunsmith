import { createFileRoute } from "@tanstack/react-router";
import { redirectToBuilds } from "./-redirect-to-builds.js";

// The build in progress is one of your builds now: see features/builds/move-drafts.ts.
export const Route = createFileRoute("/builder/")({
  beforeLoad: redirectToBuilds,
});
