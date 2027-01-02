import { useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuestProgress, type Quest, type WeaponListItem } from "@tarkov/data";
import { cn, focusRing } from "@tarkov/ui";
import { traderLabel } from "../builder/where-to-get.js";
import { createStockBuild, type GameData } from "../builds/build-figures.js";
import type { SavedBuild } from "../builds/saved-builds.js";
import { StorageRefused } from "../builds/storage-refused.js";
import { TraderPicture } from "../profile/trader-picture.js";
import { stepsLeft } from "../quests/steps.js";
import { PANEL_LINK } from "./panel.js";

const SHOWN = 3;
const ROW =
  "-mx-2 grid min-h-[50px] w-[calc(100%+1rem)] grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-[var(--radius)] px-2 py-1.5 text-left hover:bg-[var(--color-divider)] max-[37.5rem]:grid-cols-[36px_minmax(0,1fr)]";

/** The first quests that want a built gun, each with the way to a build that passes. */
export function GunsmithQuests({
  quests,
  game,
  builds,
}: {
  quests: readonly Quest[];
  game: GameData;
  builds: readonly SavedBuild[];
}) {
  const navigate = useNavigate();
  const [refused, setRefused] = useState(false);
  // The page stays up while the editor loads, and a second press there is not a second build.
  const started = useRef(false);
  const start = (weapon: WeaponListItem, quest: string) => {
    if (started.current) return;
    const id = createStockBuild(game, weapon);
    setRefused(id === null);
    if (id === null) return;
    started.current = true;
    void navigate({ to: "/builds/$id", params: { id }, search: { quest } });
  };
  const more = quests.length - SHOWN;
  return (
    <>
      {refused && <StorageRefused />}
      <ul aria-label="Gunsmith quests">
        {quests.slice(0, SHOWN).map((quest) => (
          <li key={quest.slug}>
            <QuestRow quest={quest} game={game} builds={builds} onStart={start} />
          </li>
        ))}
      </ul>
      {more > 0 && (
        <Link to="/quests" className={PANEL_LINK}>
          See {more} more in Quests
        </Link>
      )}
    </>
  );
}

function QuestRow({
  quest,
  game,
  builds,
  onStart,
}: {
  quest: Quest;
  game: GameData;
  builds: readonly SavedBuild[];
  onStart: (weapon: WeaponListItem, quest: string) => void;
}) {
  const { progress } = useQuestProgress();
  const left = stepsLeft(progress, quest);
  const weapon = gunFor(quest, left, game);
  const own = weapon && builds.find(({ build }) => build.weaponId === weapon.id);
  const text = [
    `${traderLabel(quest.trader)} wants a modded ${weapon?.shortName ?? "gun"}.`,
    ...(left.every((step) => step.where === "noRaid") ? ["No raid needed."] : []),
  ].join(" ");
  const content = (
    <>
      <TraderPicture trader={quest.trader} className="size-9 max-sm:size-9" />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <b className="block text-15 font-semibold leading-[1.3]">{quest.name}</b>{" "}
        <span className="block text-13 leading-[1.35] text-[var(--color-foreground-2)]">
          {text}
        </span>
      </span>{" "}
      <span className="inline-flex min-h-11 items-center text-sm font-semibold text-[var(--color-primary-text)] max-[37.5rem]:col-start-2">
        {weapon === undefined ? "Open the quest" : "Find a build that passes"}
      </span>
    </>
  );
  const className = cn(ROW, focusRing);
  if (weapon === undefined) {
    return (
      <Link to="/quests" search={{ quest: quest.slug }} className={className}>
        {content}
      </Link>
    );
  }
  if (own) {
    return (
      <Link
        to="/builds/$id"
        params={{ id: own.id }}
        search={{ quest: quest.slug }}
        className={className}
      >
        {content}
      </Link>
    );
  }
  return (
    <button type="button" className={className} onClick={() => onStart(weapon, quest.slug)}>
      {content}
    </button>
  );
}

/** The first gun still to build for it that the Builder has and can check against the quest. */
function gunFor(
  quest: Quest,
  left: Quest["steps"],
  { snapshot, weapons }: GameData,
): WeaponListItem | undefined {
  const checked = snapshot.gunsmith.quests.find((q) => q.normalizedName === quest.slug);
  const id = left
    .filter((step) => step.kind === "buildWeapon")
    .flatMap((step) => step.items)
    .find((item) => weapons.has(item) && checked?.builds.some((b) => b.weaponId === item));
  return id === undefined ? undefined : weapons.get(id);
}
