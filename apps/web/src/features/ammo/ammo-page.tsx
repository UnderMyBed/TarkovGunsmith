import { useState } from "react";
import { useAmmoData } from "@tarkov/data";
import { Skeleton } from "@tarkov/ui";
import { GameDataErrorCard } from "../builder/game-data-error.js";
import { PAGE } from "../nav/page.js";
import { useKeptFocus } from "../profile/use-kept-focus.js";
import { AmmoBoard } from "./ammo-board.js";
import { AmmoTitle } from "./ammo-title.js";

/**
 * `/ammo`: every round, by how many hits it takes to kill what the player is up against. `caliber`
 * is the one to show.
 */
export function AmmoPage({ caliber }: { caliber?: string | undefined }) {
  const { data, error, refetch } = useAmmoData();
  // "Try again" goes away when pressed, and the heading it leaves focus to with the loading.
  const [hasRetried, setHasRetried] = useState(false);
  const state = data !== undefined ? "ready" : error !== null ? "failed" : "loading";
  const title = useKeptFocus<HTMLHeadingElement>(hasRetried ? state : "");
  const retry = () => {
    setHasRetried(true);
    void refetch();
  };
  if (data !== undefined) return <AmmoBoard data={data} caliber={caliber} title={title} />;
  return (
    <div className={PAGE}>
      <AmmoTitle ref={title} />
      {error !== null ? (
        <GameDataErrorCard error={error} onRetry={retry} />
      ) : (
        <div role="status" aria-busy="true" aria-label="Loading the rounds">
          <Skeleton rows={8} height="3rem" />
        </div>
      )}
    </div>
  );
}
