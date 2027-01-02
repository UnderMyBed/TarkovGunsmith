import { useState } from "react";
import { SnapshotVersionError, useQuestData } from "@tarkov/data";
import { Skeleton } from "@tarkov/ui";
import { GameDataErrorCard } from "../builder/game-data-error.js";
import { PageTitle } from "../nav/page-title.js";
import { PAGE } from "../nav/page.js";
import { useKeptFocus } from "../profile/use-kept-focus.js";
import { QuestBoardView } from "./quest-board.js";

/** `/quests`: which of the player's quests they can work on where, and what to bring. */
export function QuestsPage() {
  const { data, error, refetch } = useQuestData();
  // "Try again" goes away when pressed, and the heading it leaves focus to with the loading.
  const [hasRetried, setHasRetried] = useState(false);
  const state = data !== undefined ? "ready" : error !== null ? "failed" : "loading";
  const title = useKeptFocus<HTMLHeadingElement>(hasRetried ? state : "");
  const retry = () => {
    setHasRetried(true);
    void refetch();
  };
  if (data !== undefined) return <QuestBoardView data={data} title={title} />;
  return (
    <div className={PAGE}>
      <PageTitle ref={title}>Quests</PageTitle>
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
        <div role="status" aria-busy="true" aria-label="Loading the quests">
          <Skeleton rows={8} height="3rem" />
        </div>
      )}
    </div>
  );
}
