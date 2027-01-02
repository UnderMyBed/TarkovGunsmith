import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { cn, focusRing } from "@tarkov/ui";
import { ItemPicture } from "../lists/item-picture.js";
import { TraderPicture } from "../profile/trader-picture.js";
import type { QuestTile } from "../quests/raid.js";
import { PANEL_LINK, ROW } from "./panel.js";
import type { RaidRow } from "./raid-view.js";

/** The most quests to list before the player asks for all of them. */
export const MOST_ROWS = 8;

/** Whether all rows show, for a list that can be cut. */
export function useCut(rows: readonly RaidRow[]) {
  const [showsAll, setShowsAll] = useState(false);
  // The button takes about the room of one more row.
  const isLong = rows.length > MOST_ROWS + 1;
  return {
    shown: showsAll || !isLong ? rows : rows.slice(0, MOST_ROWS),
    button: isLong && (
      <button
        type="button"
        aria-expanded={showsAll}
        onClick={() => setShowsAll(!showsAll)}
        className={PANEL_LINK}
      >
        {showsAll ? "Show fewer" : `Show all ${rows.length} quests`}
      </button>
    ),
  };
}

/** One quest and what to do for it. */
function QuestLink({ row, map }: { row: RaidRow; map?: string }) {
  const { quest, number, lines, side } = row;
  const isNumbered = number !== null;
  return (
    <Link
      to="/quests"
      search={{ quest: quest.slug, ...(map !== undefined && { map }) }}
      className={cn(
        "-mx-2 grid min-h-[50px] items-center gap-x-3 rounded-[var(--radius)] px-2 py-1.5 hover:bg-[var(--color-divider)]",
        isNumbered
          ? "grid-cols-[26px_36px_minmax(0,1fr)_auto] max-sm:grid-cols-[26px_minmax(0,1fr)_auto]"
          : "grid-cols-[36px_minmax(0,1fr)_auto]",
        focusRing,
      )}
    >
      {isNumbered && (
        <span
          aria-hidden
          data-number=""
          className="size-[26px] rounded-full bg-[var(--color-primary)] text-center font-mono text-13 font-semibold leading-[26px] text-[var(--color-primary-foreground)]"
        >
          {number}
        </span>
      )}
      <TraderPicture
        trader={quest.trader}
        className={cn("size-9 max-sm:size-9", isNumbered && "max-sm:hidden")}
      />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        <b className="block font-semibold leading-[1.3]">{quest.name}</b>{" "}
        {lines.map((line, i) => (
          <span
            key={i}
            className="line-clamp-2 text-13 leading-[1.35] text-[var(--color-foreground-2)] max-sm:line-clamp-3"
          >
            {line}{" "}
          </span>
        ))}
      </span>{" "}
      {side !== "" && (
        <span className="whitespace-nowrap text-13 text-[var(--color-muted-foreground)] max-[20rem]:col-start-2">
          {side}
        </span>
      )}
    </Link>
  );
}

export const QuestLinks = ({ rows, map }: { rows: readonly RaidRow[]; map?: string }) => (
  <ul>
    {rows.map((row) => (
      <li key={row.quest.slug}>
        <QuestLink row={row} map={map} />
      </li>
    ))}
  </ul>
);

/** What to bring for the quests listed. `isWide`: it is as wide as the panel on a tablet. */
export function TakeLinks({
  tiles,
  map,
  isWide,
}: {
  tiles: readonly QuestTile[];
  map?: string;
  isWide: boolean;
}) {
  if (tiles.length === 0) {
    return <p className="text-[var(--color-muted-foreground)]">Nothing that we know of.</p>;
  }
  return (
    <ul
      className={cn(
        isWide &&
          "max-[73.75rem]:grid max-[73.75rem]:grid-cols-2 max-[73.75rem]:gap-x-6 max-sm:grid-cols-1",
      )}
    >
      {tiles.map(({ key, item, name, countText, quests, questText }) => (
        <li key={key} className="min-w-0">
          <Link
            to="/quests"
            search={{ quest: quests[0]!.slug, ...(map !== undefined && { map }) }}
            className={ROW}
          >
            {item !== null && <ItemPicture item={item} />}
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <b className="block text-sm font-semibold leading-[1.3]">
                {name}
                {countText !== "" && ` ${countText}`}
              </b>{" "}
              <span className="block text-13 leading-[1.35] text-[var(--color-muted-foreground)]">
                {questText}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
