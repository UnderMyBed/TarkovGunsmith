import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useAmmoData, useLivePrices, usePlayerProfile, type Quest } from "@tarkov/data";
import { Skeleton } from "@tarkov/ui";
import type { AmmoRow } from "../ammo/evaluate.js";
import { QuestNameProvider } from "../builder/quest-names.js";
import { useGameData } from "../builds/build-figures.js";
import { useSavedBuilds } from "../builds/saved-builds.js";
import { useKeptFocus } from "../profile/use-kept-focus.js";
import { GunsmithQuests } from "./builds-quests.js";
import { BuildRow } from "./builds-row.js";
import { Trouble } from "./builds-trouble.js";
import { PANEL_LINK, Panel } from "./panel.js";
import { bestRounds } from "./rounds-best.js";

const SHOWN = 4;
const GRID = "grid grid-cols-2 gap-x-6 max-[53.75rem]:grid-cols-1";

/**
 * The player's builds, last changed first, and the quests that want a built gun. Nothing with
 * neither. It loads what it shows, and says what of it didn't load.
 */
export function HomeBuilds({ gunsmith }: { gunsmith: readonly Quest[] }) {
  const { builds } = useSavedBuilds();
  const { gate } = usePlayerProfile();
  const { game, error, retry } = useGameData();
  const live = useLivePrices();
  const ammo = useAmmoData();
  const [all, setAll] = useState(false);
  const [hasRetried, setHasRetried] = useState(false);
  // "Try again" goes away when pressed.
  const states = [game === null ? (error?.message ?? "") : "in", live.status, ammo.status].join();
  const body = useKeptFocus<HTMLDivElement>(hasRetried ? states : "");

  const calibers = useMemo(
    () =>
      builds
        .flatMap(({ build }) => game?.weapons.get(build.weaponId)?.properties.caliber ?? [])
        .join(),
    [builds, game],
  );
  const rounds = useMemo<ReadonlyMap<string, AmmoRow> | null>(() => {
    if (ammo.data === undefined) return null;
    const best = bestRounds(ammo.data, gate, new Set(calibers.split(",")));
    return new Map(best.map((row) => [row.round.caliber, row]));
  }, [ammo.data, gate, calibers]);

  const has = builds.length > 0;
  if (!has && gunsmith.length === 0) return null;
  const again = (refetch: () => unknown) => () => {
    setHasRetried(true);
    void refetch();
  };
  const shown = all ? builds : builds.slice(0, SHOWN);
  const seller = gate === null ? "traders sell" : "you can buy";
  const saysRounds = has && ammo.error === null && (rounds === null || rounds.size > 0);
  return (
    <QuestNameProvider>
      <Panel
        title={has ? "Your builds" : "Guns your quests want"}
        aside={
          has && (
            <Link to="/builds" className={PANEL_LINK}>
              All builds
            </Link>
          )
        }
        note={
          saysRounds ? `With the best round ${seller} for each, against class 4 armor.` : undefined
        }
      >
        <div ref={body} tabIndex={-1} className="outline-none">
          {game === null && error !== null && (
            <Trouble what={has ? "Your builds" : "The guns"} error={error} onRetry={again(retry)} />
          )}
          {game === null && error === null && (
            <Loading builds={shown.length} quests={Math.min(gunsmith.length, 3)} />
          )}
          {game !== null && has && (
            <>
              {live.error !== null && live.data === undefined && (
                <Trouble what="Prices" error={live.error} onRetry={again(live.refetch)} />
              )}
              {ammo.error !== null && (
                <Trouble what="Rounds" error={ammo.error} onRetry={again(ammo.refetch)} />
              )}
              <ul aria-label="Builds" className={GRID}>
                {shown.map((saved) => (
                  <li key={saved.id} className="min-w-0">
                    <BuildRow
                      game={game}
                      gate={gate}
                      saved={saved}
                      rounds={ammo.error === null ? rounds : NO_ROUNDS}
                    />
                  </li>
                ))}
              </ul>
              {builds.length > SHOWN && (
                <button
                  type="button"
                  aria-expanded={all}
                  onClick={() => setAll(!all)}
                  className={PANEL_LINK}
                >
                  {all ? "Show fewer" : `Show all ${builds.length} builds`}
                </button>
              )}
            </>
          )}
          {game !== null && gunsmith.length > 0 && (
            <div className={has ? "mt-2.5 border-t border-[var(--color-border)] pt-2.5" : ""}>
              <GunsmithQuests quests={gunsmith} game={game} builds={builds} />
            </div>
          )}
        </div>
      </Panel>
    </QuestNameProvider>
  );
}

const NO_ROUNDS: ReadonlyMap<string, AmmoRow> = new Map();

/** As high as what it stands for. */
function Loading({ builds, quests }: { builds: number; quests: number }) {
  return (
    <div role="status" aria-busy="true" aria-label="Loading the guns">
      <div className={GRID}>
        {Array.from({ length: builds }, (_, i) => (
          <div key={i} className="h-24 py-2">
            <Skeleton height="100%" />
          </div>
        ))}
      </div>
      {quests > 0 && (
        <div className={builds > 0 ? "mt-2.5 pt-2.5" : ""}>
          {Array.from({ length: quests }, (_, i) => (
            <div key={i} className="h-14 py-1.5 max-[37.5rem]:h-[5.5rem]">
              <Skeleton height="100%" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
