import { useState } from "react";
import { Card, cn, focusRing } from "@tarkov/ui";
import { ItemPicture } from "../lists/item-picture.js";
import type { QuestTile } from "./raid.js";

/** Things to take or keep, each with the quests it is for. A long list starts cut. */
export function RaidTiles({
  title,
  none,
  tiles,
  first,
  firstOnPhone,
  onOpen,
}: {
  title: string;
  /** What to say when there are no tiles. */
  none: string;
  tiles: readonly QuestTile[];
  /** How many show before the player asks for all. */
  first: number;
  firstOnPhone: number;
  onOpen: (tile: QuestTile) => void;
}) {
  const [showsAll, setShowsAll] = useState(false);
  return (
    <Card className={cn("px-4 py-3.5", tiles.length === 0 && "self-start")}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-15 font-semibold">{title}</h2>
        {tiles.length > firstOnPhone && (
          <button
            type="button"
            aria-expanded={showsAll}
            onClick={() => setShowsAll(!showsAll)}
            className={cn(
              "-my-3 min-h-11 shrink-0 rounded-[var(--radius)] text-13 font-semibold text-[var(--color-primary-text)]",
              tiles.length <= first && "min-[43.8125rem]:hidden",
              focusRing,
            )}
          >
            {showsAll ? "Show fewer" : `Show all ${tiles.length}`}
          </button>
        )}
      </div>
      {tiles.length === 0 ? (
        <p className="mt-2 text-[var(--color-muted-foreground)]">{none}</p>
      ) : (
        <ul className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(min(230px,100%),1fr))] gap-x-3.5 gap-y-1 max-[43.8125rem]:grid-cols-1 max-[43.8125rem]:gap-0">
          {tiles.map((tile, i) => (
            <li
              key={tile.key}
              className={cn(
                !showsAll && i >= first && "hidden",
                !showsAll && i >= firstOnPhone && "max-[43.8125rem]:hidden",
              )}
            >
              <Tile tile={tile} onPress={() => onOpen(tile)} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Tile({ tile, onPress }: { tile: QuestTile; onPress: () => void }) {
  return (
    <button
      type="button"
      onClick={onPress}
      className={cn(
        "group flex h-full min-h-[52px] w-full items-center gap-2.5 rounded-[var(--radius)] py-1.5 text-left max-[43.8125rem]:min-h-11 max-[43.8125rem]:py-[3px]",
        focusRing,
      )}
    >
      {tile.item !== null && <ItemPicture item={tile.item} className="max-[43.8125rem]:size-9" />}
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm font-semibold leading-[1.25] group-hover:text-[var(--color-primary-text)]">
          {tile.name}
        </span>{" "}
        <span className="block truncate text-12 leading-[1.45] text-[var(--color-muted-foreground)]">
          {tile.questText}
        </span>
      </span>{" "}
      <span className="font-mono text-sm">{tile.countText}</span>
    </button>
  );
}
