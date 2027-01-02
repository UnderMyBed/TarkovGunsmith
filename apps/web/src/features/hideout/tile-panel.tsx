import { useState, type ReactNode } from "react";
import { Card, Skeleton, cn, focusRing } from "@tarkov/ui";
import { ItemPicture } from "../lists/item-picture.js";
import { ToDetails } from "../lists/list-row.js";
import type { Chosen } from "./choice.js";
import { TILE_LIMIT, type ItemTile } from "./tiles.js";

const PHONE_LIMIT = 4;
/** From the seventh on a wide page and the fifth on a phone, they wait for "Show all". */
const cutAt = (index: number) =>
  cn(index >= TILE_LIMIT && "hidden", index >= PHONE_LIMIT && "max-[43.8125rem]:hidden");

/** Items to get, the first few until the player asks for all. */
export function TilePanel({
  title,
  note,
  none,
  tiles,
  chosen,
  inline,
  isWaiting = false,
  onPress,
  onDetails,
  children,
}: {
  title: string;
  note: ReactNode;
  /** What to say when there are no tiles. */
  none: string;
  tiles: readonly ItemTile[];
  chosen: Chosen | null;
  /** Whether details open under a tile, which then says if they are. */
  inline: boolean;
  /** Whether the order of the tiles isn't known yet. */
  isWaiting?: boolean;
  onPress: (tile: ItemTile, button: HTMLElement) => void;
  onDetails: () => void;
  /** The chosen item's details, when they go under its tile. */
  children: ReactNode;
}) {
  const [showsAll, setShowsAll] = useState(false);
  const count = tiles.length;
  return (
    <Card role="region" aria-label={title} className="px-4 py-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-15 font-semibold">{title}</h2>
        {count > PHONE_LIMIT && (
          <button
            type="button"
            aria-expanded={showsAll}
            aria-label={`${showsAll ? "Show fewer" : `Show all ${count}`}, ${title.toLowerCase()}`}
            onClick={() => setShowsAll(!showsAll)}
            className={cn(
              "-my-3 min-h-11 shrink-0 rounded-[var(--radius)] text-13 font-semibold text-[var(--color-primary-text)]",
              count <= TILE_LIMIT && "min-[43.8125rem]:hidden",
              focusRing,
            )}
          >
            {showsAll ? "Show fewer" : `Show all ${count}`}
          </button>
        )}
      </div>
      <div className="mt-0.5 max-w-[70ch] text-13 text-[var(--color-muted-foreground)]">{note}</div>
      {count === 0 && <p className="mt-2.5">{none}</p>}
      <ul
        aria-busy={isWaiting || undefined}
        className="mt-2 grid grid-cols-1 gap-x-6 empty:hidden min-[43.8125rem]:max-[62.5rem]:grid-cols-[repeat(auto-fill,minmax(300px,1fr))]"
      >
        {tiles.map((tile, i) => {
          const isOn = chosen?.kind === "item" && chosen.need === tile.need.key;
          const cut = showsAll ? "" : cutAt(i);
          if (isWaiting) {
            return (
              <li key={i} aria-hidden className={cn("h-[52px] py-1.5 max-[43.8125rem]:h-11", cut)}>
                <Skeleton height="100%" />
              </li>
            );
          }
          return (
            <li key={tile.need.key} className={cn("contents", cut)}>
              <div className={cn("relative flex items-center", cut)}>
                <Tile tile={tile} isOn={isOn} inline={inline} onPress={onPress} />
                {isOn && !inline && <ToDetails onPress={onDetails} />}
              </div>
              {isOn && inline && (
                <div
                  id={`${tileId(tile)}-details`}
                  className={cn(
                    "col-span-full mb-2 mt-1 rounded-[var(--radius)] border border-[var(--color-border-strong)] bg-[var(--color-muted)] p-4",
                    cut,
                  )}
                >
                  {children}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

const tileId = ({ need }: ItemTile) => `hideout-tile-${need.key.replace(":", "-")}`;

function Tile({
  tile,
  isOn,
  inline,
  onPress,
}: {
  tile: ItemTile;
  isOn: boolean;
  inline: boolean;
  onPress: (tile: ItemTile, button: HTMLElement) => void;
}) {
  const id = tileId(tile);
  return (
    <button
      id={id}
      type="button"
      aria-label={tile.label}
      aria-describedby={`${id}-text`}
      aria-pressed={inline ? undefined : isOn}
      aria-expanded={inline ? isOn : undefined}
      aria-controls={inline && isOn ? `${id}-details` : undefined}
      onClick={(e) => onPress(tile, e.currentTarget)}
      className={cn(
        "group flex min-h-[52px] w-full min-w-0 items-center gap-2.5 rounded-[var(--radius)] py-1.5 text-left max-[43.8125rem]:min-h-11 max-[43.8125rem]:py-[3px]",
        // With large text on a phone a whole name fits only without the count beside it.
        "max-[15rem]:flex-wrap",
        focusRing,
      )}
    >
      <ItemPicture item={tile.need.item} className="max-[43.8125rem]:size-9" />
      <span className="min-w-0 flex-1 max-[15rem]:basis-[5rem]">
        <span
          className={cn(
            "line-clamp-2 break-words text-sm font-semibold leading-[1.25] max-[15rem]:line-clamp-none group-hover:text-[var(--color-primary-text)]",
            isOn && "text-[var(--color-primary-text)]",
          )}
        >
          {tile.name}
        </span>{" "}
        <span
          id={`${id}-text`}
          className="block truncate text-12 leading-[1.45] text-[var(--color-muted-foreground)]"
        >
          {tile.text}
        </span>
      </span>{" "}
      <span className="ml-auto whitespace-nowrap font-mono text-sm">{tile.progress}</span>
    </button>
  );
}
