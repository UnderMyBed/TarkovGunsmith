import { useState } from "react";
import { useSearch } from "@tanstack/react-router";
import { SnapshotVersionError, useMapData, useQuestData } from "@tarkov/data";
import { Skeleton } from "@tarkov/ui";
import { GameDataErrorCard } from "../builder/game-data-error.js";
import { PageTitle } from "../nav/page-title.js";
import { PAGE } from "../nav/page.js";
import { useKeptFocus } from "../profile/use-kept-focus.js";
import { MapBoardView } from "./map-board.js";

/** `/maps`: where the player's quests, the ways out and the bosses are. */
export function MapsPage() {
  const maps = useMapData();
  const quests = useQuestData();
  const { map: link } = useSearch({ from: "/maps" });
  const error = maps.error ?? quests.error;
  const isReady = maps.data !== undefined && quests.data !== undefined;
  // "Try again" goes away when pressed, and the heading it leaves focus to with the loading.
  const [hasRetried, setHasRetried] = useState(false);
  const state = isReady ? "ready" : error !== null ? "failed" : "loading";
  const title = useKeptFocus<HTMLHeadingElement>(hasRetried ? state : "");
  const retry = () => {
    setHasRetried(true);
    for (const query of [maps, quests]) if (query.isError) void query.refetch();
  };
  if (isReady) {
    return (
      <MapBoardView key={link} data={maps.data} quests={quests.data} link={link} title={title} />
    );
  }
  return (
    <div className={PAGE}>
      <PageTitle ref={title}>Maps</PageTitle>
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
        <div role="status" aria-busy="true" aria-label="Loading the maps">
          <Skeleton rows={8} height="3rem" />
        </div>
      )}
    </div>
  );
}
