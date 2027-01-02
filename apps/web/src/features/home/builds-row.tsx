import { useMemo, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { PriceGate } from "@tarkov/data";
import { cn, focusRing } from "@tarkov/ui";
import { costText } from "../ammo/ammo-text.js";
import type { AmmoRow } from "../ammo/evaluate.js";
import { useQuestName } from "../builder/quest-names.js";
import { buildName, savedCard, type GameData } from "../builds/build-figures.js";
import { GunPicture } from "../builds/gun-picture.js";
import { openBuild } from "../builds/open-build.js";
import type { SavedBuild } from "../builds/saved-builds.js";
import { killText } from "./rounds-best.js";

/** One of the player's builds: what it does, costs, loads, and what keeps them from buying it. */
export function BuildRow({
  game,
  gate,
  saved,
  rounds,
}: {
  game: GameData;
  gate: PriceGate;
  saved: SavedBuild;
  /** The best round to buy by caliber; `null` while that is on its way. */
  rounds: ReadonlyMap<string, AmmoRow> | null;
}) {
  const questName = useQuestName();
  const weapon = game.weapons.get(saved.build.weaponId);
  const card = useMemo(() => {
    if (weapon === undefined) return null;
    return savedCard(game, gate, weapon, openBuild(saved, game.snapshot).build, questName);
  }, [game, gate, saved, weapon, questName]);
  const round = weapon && rounds?.get(weapon.properties.caliber);
  return (
    <Link
      to="/builds/$id"
      params={{ id: saved.id }}
      className={cn(
        "-mx-2 grid grid-cols-[128px_minmax(0,1fr)_auto] items-center gap-x-3.5 rounded-[var(--radius)] p-2 hover:bg-[var(--color-divider)] max-[73.75rem]:grid-cols-[96px_minmax(0,1fr)_auto] max-[53.75rem]:items-start max-[37.5rem]:grid-cols-[96px_minmax(0,1fr)] max-[37.5rem]:grid-rows-[auto_1fr]",
        focusRing,
      )}
    >
      <span className="block h-[72px] overflow-hidden rounded-[var(--radius)] bg-[var(--color-muted)] max-[73.75rem]:h-[54px]">
        {card !== null && weapon !== undefined && (
          <GunPicture picture={card.picture} weaponId={weapon.id} className="h-full w-full" />
        )}
      </span>
      <span className="min-w-0 text-13 leading-[1.45] [overflow-wrap:anywhere] max-[37.5rem]:col-start-2 max-[37.5rem]:row-span-2 max-[37.5rem]:row-start-1">
        <b className="block text-15 font-semibold">{buildName(game, saved)}</b>{" "}
        {card === null ? (
          <Line className="text-[var(--color-worse)]">
            This build’s gun is no longer in the game.
          </Line>
        ) : (
          <>
            <Line className="text-[var(--color-muted-foreground)]">{card.stats}</Line>{" "}
            {rounds === null && <Line>&nbsp;</Line>}
            {round && (
              <Line>
                Load <strong className="font-semibold">{round.round.shortName}</strong>:{" "}
                {[killText(round), costText(round.access)].filter(Boolean).join(", ")}
              </Line>
            )}{" "}
            <Status status={card.status} prices={game.prices.state} hasProfile={gate !== null} />
          </>
        )}
      </span>{" "}
      <span className="self-start pt-[3px] text-right font-mono text-sm font-medium max-[37.5rem]:col-start-1 max-[37.5rem]:row-start-2 max-[37.5rem]:text-left max-[37.5rem]:text-13">
        {card !== null && (card.price ?? (game.prices.state === "ready" ? "" : "—"))}
      </span>
    </Link>
  );
}

const Line = ({ className, children }: { className?: string; children: ReactNode }) => (
  <span className={cn("block", className)}>{children}</span>
);

/** Its first problem. Only with prices and a profile is it known that there is none. */
function Status({
  status,
  prices,
  hasProfile,
}: {
  status: ReturnType<typeof savedCard>["status"];
  prices: GameData["prices"]["state"];
  hasProfile: boolean;
}) {
  if (status.problem) return <Line className="text-[var(--color-worse)]">{status.text}</Line>;
  if (prices === "loading") return <Line>&nbsp;</Line>;
  if (prices === "ready" && hasProfile) {
    return <Line className="text-[var(--color-better)]">You can buy all of it</Line>;
  }
  return <Line className="text-[var(--color-muted-foreground)]">{status.text}</Line>;
}
