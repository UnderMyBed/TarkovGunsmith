import type { RefObject } from "react";
import type { GameMode } from "@tarkov/data";
import { cn } from "@tarkov/ui";
import { SELECT } from "../ammo/select.js";
import { Segments } from "../hideout/segments.js";
import { Chip } from "../lists/chip.js";
import { PageTitle } from "../nav/page-title.js";
import { accessText, mapFacts, versionText, type MapChoice } from "./picker.js";
import type { MapBoardState } from "./use-map-board.js";

/** A phone has room for this many maps as buttons. The rest are in its list. */
const PHONE_CHIPS = 3;
const ON_PHONE = "max-[43.8125rem]:flex-1 max-[43.8125rem]:justify-center max-[43.8125rem]:px-1.5";
/** Where nine maps and the list of others just fit one row. */
const TIGHT = "min-[80rem]:max-[90rem]:px-2";
const NOT_ON_PHONE = "max-[43.8125rem]:hidden";

/** The page's name and the maps to pick from. */
export function MapPicker({
  board,
  title,
}: {
  board: MapBoardState;
  title: RefObject<HTMLHeadingElement | null>;
}) {
  const { choices, map } = board;
  const { chips, others } = choices;
  return (
    <div className="flex flex-wrap items-center gap-2 min-[80rem]:max-[90rem]:gap-1.5">
      <div className="mr-2 max-[43.8125rem]:basis-full">
        <PageTitle ref={title}>Maps</PageTitle>
      </div>
      {chips.map(({ slug, shortName, count }, i) => (
        <Chip
          key={slug}
          name={shortName}
          count={count > 0 ? count : undefined}
          unit={slug !== map.slug ? undefined : count === 1 ? "quest" : "quests"}
          isOn={slug === map.slug}
          className={cn(TIGHT, i < PHONE_CHIPS ? ON_PHONE : NOT_ON_PHONE)}
          onPress={() => board.pickMap(slug)}
        />
      ))}
      <OtherMaps board={board} maps={others} className={cn(TIGHT, NOT_ON_PHONE)} />
      <OtherMaps
        board={board}
        maps={[...chips.slice(PHONE_CHIPS), ...others]}
        className="w-full min-[43.8125rem]:hidden"
      />
    </div>
  );
}

function OtherMaps({
  board,
  maps,
  className,
}: {
  board: MapBoardState;
  maps: readonly MapChoice[];
  className: string;
}) {
  if (maps.length === 0) return null;
  const isOn = maps.some(({ slug }) => slug === board.map.slug);
  return (
    <select
      aria-label="Another map"
      value={isOn ? board.map.slug : ""}
      onChange={(e) => e.target.value !== "" && board.pickMap(e.target.value)}
      className={cn(
        SELECT,
        "font-semibold",
        isOn &&
          "border-[var(--color-primary)] bg-[var(--color-selected)] text-[var(--color-primary-text)]",
        className,
      )}
    >
      <option value="">Another map</option>
      {maps.map(({ slug, name, count }) => (
        <option key={slug} value={slug}>
          {count > 0 ? `${name}, ${count}` : name}
        </option>
      ))}
    </select>
  );
}

const MODE_NAMES: Readonly<Record<GameMode, string>> = {
  pvp: "PvP",
  pve: "PvE",
  season: "Season",
};

const SEGMENTS = "max-[43.8125rem]:basis-full";

/** Which map this is and what to know before going, and how the player plays it. */
export function MapHeading({ board }: { board: MapBoardState }) {
  const { map, mode } = board;
  const access = accessText(map.modes[mode].access);
  const version = versionText(map.slug, board.hasQuests);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 max-[43.8125rem]:gap-x-3">
      <h2 className="text-20 font-semibold">{map.name}</h2>
      <p className="text-[var(--color-foreground-2)]">{mapFacts(map)}</p>
      {access !== "" && <p className="text-[var(--color-foreground-2)]">{access}</p>}
      {version !== "" && <p className="text-[var(--color-foreground-2)]">{version}</p>}
      <div className="ml-auto flex flex-wrap gap-2 max-[43.8125rem]:ml-0 max-[43.8125rem]:basis-full">
        {map.modes[mode].nightBosses !== null && (
          <Segments
            label="Time of day"
            segments={[
              { value: "day", label: "Day" },
              { value: "night", label: "Night" },
            ]}
            value={board.isNight ? "night" : "day"}
            className={SEGMENTS}
            onPick={(time) => board.pickTime(time === "night")}
          />
        )}
        <Segments
          label="Game mode"
          segments={board.modes.map((value) => ({ value, label: MODE_NAMES[value] }))}
          value={mode}
          className={SEGMENTS}
          onPick={board.pickMode}
        />
      </div>
    </div>
  );
}
