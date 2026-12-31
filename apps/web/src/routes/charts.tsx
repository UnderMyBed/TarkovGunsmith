import { createFileRoute } from "@tanstack/react-router";
import { redirectToBuilds } from "./-redirect-to-builds.js";

// Parked: the page lives in src/features/ and is not routed. See -redirect-to-builds.ts.
export const Route = createFileRoute("/charts")({
  beforeLoad: redirectToBuilds,
});
