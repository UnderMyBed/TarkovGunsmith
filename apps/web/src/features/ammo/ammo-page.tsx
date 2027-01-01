import { useAmmoData } from "@tarkov/data";
import { Skeleton } from "@tarkov/ui";
import { GameDataErrorCard } from "../builder/game-data-error.js";
import { PAGE } from "../nav/page.js";
import { AmmoBoard } from "./ammo-board.js";

/** `/ammo`: every round, by how many hits it takes to kill what the player is up against. */
export function AmmoPage() {
  const { data, error, refetch } = useAmmoData();
  if (data !== undefined) return <AmmoBoard data={data} />;
  return (
    <div className={PAGE}>
      <h1 className="text-[27px] font-bold leading-[1.15]">Ammo</h1>
      {error !== null ? (
        <GameDataErrorCard error={error} onRetry={() => void refetch()} />
      ) : (
        <div role="status" aria-busy="true" aria-label="Loading the rounds">
          <Skeleton rows={8} height="3rem" />
        </div>
      )}
    </div>
  );
}
