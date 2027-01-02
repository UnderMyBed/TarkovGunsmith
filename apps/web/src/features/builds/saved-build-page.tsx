import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useBuilderSnapshot } from "@tarkov/data";
import { Skeleton, buttonVariants, cn } from "@tarkov/ui";
import { useTrackOnce } from "../../observability/track-hooks.js";
import { BuilderPage } from "../builder/builder-page.js";
import { GameDataErrorCard } from "../builder/game-data-error.js";
import { PAGE } from "../nav/page.js";
import { openBuild } from "./open-build.js";
import { isStored, onChangedElsewhere, readSavedBuild } from "./saved-builds.js";

/**
 * `/builds/:id`: the editor over one of the player's builds, read from this browser. With `auto`
 * it is open at Auto build, and with `quest` at that quest's check.
 */
export function SavedBuildPage({
  id,
  auto,
  quest,
}: {
  id: string;
  auto: boolean;
  quest?: string | undefined;
}) {
  const snapshot = useBuilderSnapshot();
  // Another tab's change to this build starts the editor again from what is stored, so the next
  // edit here builds on that one instead of undoing it.
  const [generation, setGeneration] = useState(0);
  useEffect(() => onChangedElsewhere(id, () => setGeneration((g) => g + 1)), [id]);
  const saved = useMemo(() => ({ generation, build: readSavedBuild(id) }), [id, generation]);
  const opened = useMemo(
    () => (saved.build && snapshot.data ? openBuild(saved.build, snapshot.data) : null),
    [saved, snapshot.data],
  );
  useTrackOnce(opened !== null, "build_loaded", { source: "saved" });

  if (saved.build === null) return <NoSuchBuild unreadable={isStored(id)} />;
  if (opened !== null)
    return (
      <BuilderPage key={saved.generation} id={id} initial={opened} auto={auto} quest={quest} />
    );
  return (
    <div className={PAGE}>
      {snapshot.error ? (
        <GameDataErrorCard error={snapshot.error} onRetry={() => void snapshot.refetch()} />
      ) : (
        <div role="status" aria-busy="true" aria-label="Loading your build">
          <Skeleton rows={6} height="4rem" />
        </div>
      )}
    </div>
  );
}

function NoSuchBuild({ unreadable }: { unreadable: boolean }) {
  return (
    <div className={PAGE}>
      <h1 className="text-[27px] font-bold leading-[1.15]">
        {unreadable ? "We can’t read this build" : "This build isn’t in this browser"}
      </h1>
      <p className="max-w-[60ch] text-sm text-[var(--color-foreground-2)]">
        {unreadable
          ? "It may have been saved by a newer version of the site. It’s still stored: reload the page to try again."
          : "Builds are kept in the browser they were made in. To open one somewhere else, share it, or save a backup file from your profile."}
      </p>
      <p>
        <Link to="/builds" className={cn(buttonVariants(), "h-11")}>
          Go to your builds
        </Link>
      </p>
    </div>
  );
}
