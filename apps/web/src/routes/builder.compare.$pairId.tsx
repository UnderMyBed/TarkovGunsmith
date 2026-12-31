import { useMemo } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { LoadPairError, useLoadPair, type BuildPair } from "@tarkov/data";
import { Button, Skeleton, buttonVariants, cn } from "@tarkov/ui";
import { ComparePage } from "../features/builder/compare/compare-page.js";
import { writeSides, type CompareSides } from "../features/builder/compare/compare-sides.js";
import { PAGE } from "../features/nav/page.js";

export const Route = createFileRoute("/builder/compare/$pairId")({
  component: SharedComparePage,
});

/** A comparison opened from its link. Picking another build moves on to the player's own. */
function SharedComparePage() {
  const { pairId } = Route.useParams();
  const query = useLoadPair(pairId);
  if (query.data) return <LoadedPair key={pairId} pair={query.data} />;
  if (query.error) return <LoadError error={query.error} onRetry={() => void query.refetch()} />;
  return (
    <div className={PAGE}>
      <h1 className={HEADING}>Compare builds</h1>
      <div role="status" aria-busy="true" aria-label="Loading the comparison">
        <Skeleton rows={6} height="4rem" />
      </div>
    </div>
  );
}

const HEADING = "text-[27px] font-bold leading-[1.15]";

function LoadedPair({ pair }: { pair: BuildPair }) {
  const navigate = useNavigate();
  const sides = useMemo<CompareSides>(
    () => ({
      left: pair.left === null ? null : { build: pair.left },
      right: pair.right === null ? null : { build: pair.right },
    }),
    [pair],
  );
  return (
    <ComparePage
      sides={sides}
      onChange={(next) => {
        writeSides(next);
        void navigate({ to: "/builder/compare" });
      }}
      shared={{
        name: pair.name,
        description: pair.description,
        profile: pair.leftProfile ?? pair.rightProfile,
      }}
    />
  );
}

function LoadError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const code = error instanceof LoadPairError ? error.code : "unreachable";
  const [title, body] = {
    "invalid-id": ["This link isn’t right", "Check that the whole link was copied."],
    "not-found": [
      "This comparison doesn’t exist",
      "Links made before comparisons were kept for good may have expired.",
    ],
    "invalid-schema": [
      "This comparison can’t be read",
      "It may have been made by a newer version of the site. Reload the page to try again.",
    ],
    unreachable: ["The comparison didn’t load", "Check your connection and try again."],
  }[code];
  return (
    <div className={PAGE}>
      <h1 className={HEADING}>{title}</h1>
      <p className="text-sm text-[var(--color-foreground-2)]">{body}</p>
      <p className="flex flex-wrap gap-2">
        {code === "unreachable" && (
          <Button className="h-11" onClick={onRetry}>
            Try again
          </Button>
        )}
        <Link
          to="/builder/compare"
          className={cn(buttonVariants({ variant: "secondary" }), "h-11")}
        >
          Compare builds of yours
        </Link>
      </p>
    </div>
  );
}
