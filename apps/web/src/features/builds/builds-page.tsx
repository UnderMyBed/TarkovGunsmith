import { useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { usePlayerProfile, type WeaponListItem } from "@tarkov/data";
import { Skeleton } from "@tarkov/ui";
import { track } from "../../observability/track.js";
import { GameDataErrorCard } from "../builder/game-data-error.js";
import { PricesLine } from "../builder/prices-line.js";
import { QuestNameProvider } from "../builder/quest-names.js";
import { PAGE } from "../nav/page.js";
import { ProfileNotice } from "../profile/profile-notice.js";
import { dataDate } from "../nav/data-date.js";
import { useGameData } from "./build-figures.js";
import { GunPicker } from "./gun-picker.js";
import { YourBuilds } from "./your-builds.js";
import { createBuild } from "./saved-builds.js";

/** `/builds`: the player's builds, and every gun a new one can start from. */
export function BuildsPage() {
  const { game, error, retry } = useGameData();
  const { gate } = usePlayerProfile();
  const navigate = useNavigate();
  const [refused, setRefused] = useState(false);
  // This page stays up while the editor loads, and a second press there is not a second build.
  const started = useRef(false);
  const guns = useMemo(() => [...(game?.weapons.values() ?? [])], [game]);

  const start = (weapon: WeaponListItem) => {
    if (started.current) return;
    const stock = game?.presets[weapon.id]?.find((p) => p.isDefault);
    const id = createBuild({ weaponId: weapon.id, attachments: stock?.attachments ?? {} });
    setRefused(id === null);
    if (id === null) return;
    started.current = true;
    track("weapon_selected", { weaponId: weapon.id });
    void navigate({ to: "/builds/$id", params: { id } });
  };

  return (
    <QuestNameProvider>
      <div className={PAGE}>
        <h1 className="text-[27px] font-bold leading-[1.15]">Your builds</h1>
        {error !== null && game === null ? (
          <GameDataErrorCard error={error} onRetry={retry} />
        ) : game === null ? (
          <div role="status" aria-busy="true" aria-label="Loading your builds">
            <Skeleton rows={6} height="4rem" />
          </div>
        ) : (
          <>
            <ProfileNotice />
            {refused && <StorageRefused />}
            <YourBuilds game={game} gate={gate} onRefused={() => setRefused(true)} />
            <GunPicker game={game} gate={gate} guns={guns} onPick={start} />
            <footer className="text-13 text-[var(--color-muted-foreground)]">
              <p>
                Ergonomics, recoil and price are for each gun as it&apos;s sold, before you change
                anything. Data from tarkov.dev, {dataDate(game.snapshot.dataAsOf)}.
              </p>
              <PricesLine prices={game.prices} />
            </footer>
          </>
        )}
      </div>
    </QuestNameProvider>
  );
}

function StorageRefused() {
  return (
    <p
      role="alert"
      className="rounded-[var(--radius-panel)] border border-[var(--color-destructive)] bg-[var(--color-card)] px-4 py-3 text-sm"
    >
      This browser didn&apos;t let us save the build. Its storage is full or turned off.
    </p>
  );
}
