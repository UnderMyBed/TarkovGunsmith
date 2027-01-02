import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { cn } from "@tarkov/ui";
import { ItemPicture } from "../lists/item-picture.js";
import { Line } from "./keep-line.js";
import { keepNote, type KeepRow } from "./keep.js";
import { Panel, PANEL_LINK, ROW } from "./panel.js";

/** How many rows show before the player asks for all. */
const FIRST = 12;
const FIRST_ON_PHONE = 6;

function KeepLink({ row }: { row: KeepRow }) {
  const line = (
    <Line
      picture={row.item !== null && <ItemPicture item={row.item} />}
      name={row.name}
      text={row.text}
      aside={`×${row.count.toLocaleString("en-US")}`}
    />
  );
  return row.quest !== null ? (
    <Link to="/quests" search={{ quest: row.quest }} className={ROW}>
      {line}
    </Link>
  ) : (
    <Link
      to="/hideout"
      search={row.upgrade === null ? {} : { upgrade: row.upgrade }}
      className={ROW}
    >
      {line}
    </Link>
  );
}

/** The items to keep when they are found in raid. A long list starts cut. */
export function HomeKeep({
  rows,
  missing = [],
  className,
}: {
  rows: readonly KeepRow[];
  /** What didn't load, so that the list is without its items. */
  missing?: readonly string[];
  className?: string;
}) {
  const [showsAll, setShowsAll] = useState(false);
  const title = "Keep these if you find them";
  if (rows.length === 0) {
    return (
      <Panel title={title} className={className}>
        <p className="text-sm text-[var(--color-muted-foreground)]">
          Nothing you need has to be found in raid right now.
        </p>
      </Panel>
    );
  }
  return (
    <Panel title={title} note={keepNote(rows)} className={className}>
      {missing.length > 0 && (
        <p className="mb-1 text-sm">
          Your {missing.join(" and ")} didn’t load, so this is not the whole list.
        </p>
      )}
      <ul className="grid grid-cols-2 gap-x-6 max-[73.75rem]:grid-cols-1 max-[53.75rem]:grid-cols-2 max-sm:grid-cols-1">
        {rows.map((row, i) => (
          <li
            key={row.key}
            className={cn(
              "min-w-0",
              !showsAll && i >= FIRST && "hidden",
              !showsAll && i >= FIRST_ON_PHONE && "max-sm:hidden",
            )}
          >
            <KeepLink row={row} />
          </li>
        ))}
      </ul>
      {rows.length > FIRST_ON_PHONE && (
        <button
          type="button"
          aria-expanded={showsAll}
          onClick={() => setShowsAll(!showsAll)}
          className={cn(PANEL_LINK, rows.length <= FIRST && "sm:hidden")}
        >
          {showsAll ? "Show fewer" : `Show all ${rows.length}`}
        </button>
      )}
    </Panel>
  );
}
