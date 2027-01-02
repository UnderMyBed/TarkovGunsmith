import { useState } from "react";
import { useSearch } from "@tanstack/react-router";
import { SnapshotVersionError, useHideoutData } from "@tarkov/data";
import { Skeleton } from "@tarkov/ui";
import { GameDataErrorCard } from "../builder/game-data-error.js";
import { PageTitle } from "../nav/page-title.js";
import { PAGE } from "../nav/page.js";
import { useKeptFocus } from "../profile/use-kept-focus.js";
import { HideoutBoardView } from "./hideout-board.js";

/** `/hideout`: what to build next, what it takes, and what to craft meanwhile. */
export function HideoutPage() {
  const { data, error, refetch } = useHideoutData();
  const link = useSearch({ from: "/hideout" });
  // "Try again" goes away when pressed, and the heading it leaves focus to with the loading.
  const [hasRetried, setHasRetried] = useState(false);
  const state = data !== undefined ? "ready" : error !== null ? "failed" : "loading";
  const title = useKeptFocus<HTMLHeadingElement>(hasRetried ? state : "");
  const retry = () => {
    setHasRetried(true);
    void refetch();
  };
  if (data !== undefined) {
    return <HideoutBoardView key={JSON.stringify(link)} data={data} link={link} title={title} />;
  }
  return (
    <div className={PAGE}>
      <PageTitle ref={title}>Hideout</PageTitle>
      {error !== null ? (
        <GameDataErrorCard
          error={error}
          text={
            error instanceof SnapshotVersionError
              ? "The site was updated, so reload the page."
              : "Check your connection, then try again."
          }
          onRetry={retry}
        />
      ) : (
        <div role="status" aria-busy="true" aria-label="Loading the hideout">
          <Skeleton rows={8} height="3rem" />
        </div>
      )}
    </div>
  );
}
