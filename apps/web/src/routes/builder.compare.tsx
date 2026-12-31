import { useState } from "react";
import { createFileRoute, Outlet, useMatchRoute } from "@tanstack/react-router";
import { ComparePage } from "../features/builder/compare/compare-page.js";
import {
  readSides,
  writeSides,
  type CompareSides,
} from "../features/builder/compare/compare-sides.js";
import { useTrackOnce } from "../observability/track-hooks.js";

export const Route = createFileRoute("/builder/compare")({
  component: CompareLayout,
});

/**
 * `/builder/compare` and its child `/builder/compare/$pairId`, which only mounts through this
 * file's `<Outlet />`. Opening Compare is counted here, so moving between the two counts once.
 */
function CompareLayout() {
  const matchRoute = useMatchRoute();
  useTrackOnce(true, "compare_opened");
  return matchRoute({ to: "/builder/compare" }) ? <OwnComparison /> : <Outlet />;
}

function OwnComparison() {
  const [sides, setSides] = useState(readSides);
  const change = (next: CompareSides) => {
    writeSides(next);
    setSides(next);
  };
  return <ComparePage sides={sides} onChange={change} />;
}
