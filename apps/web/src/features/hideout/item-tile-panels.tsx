import type { ReactNode } from "react";
import type { Chosen } from "./choice.js";
import { NoPrices } from "./no-prices.js";
import { TilePanel } from "./tile-panel.js";
import type { ItemTile } from "./tiles.js";
import type { HideoutBoardState } from "./use-hideout-board.js";

/** What the chosen upgrades still need, by how it can be got. */
export function ItemTilePanels({
  board,
  onOpen,
  onDetails,
  onRetry,
  children,
}: {
  board: HideoutBoardState;
  onOpen: (next: Chosen, button: HTMLElement) => void;
  onDetails: () => void;
  onRetry: () => void;
  /** The chosen item's details, when they go under its tile. */
  children: ReactNode;
}) {
  const { tiles, status, shown, inline } = board;
  const shared = {
    chosen: shown,
    inline,
    onDetails,
    onPress: ({ need }: ItemTile, button: HTMLElement) =>
      onOpen({ kind: "item", key: need.item, need: need.key }, button),
  };
  const cost = {
    loading: (
      <p aria-label="Loading prices">
        <span aria-hidden className="invisible">
          {tiles.costRoom}
        </span>
      </p>
    ),
    ready: <p>{tiles.costText}</p>,
    error: <NoPrices onRetry={onRetry}>{tiles.costText}</NoPrices>,
  }[status.state];
  return (
    <div className="grid gap-4 min-[62.5rem]:grid-cols-2">
      <TilePanel
        key={`find ${board.scopeKey}`}
        title="Find in raid"
        note="Bought ones don’t count for these. Crafted ones do."
        none="Nothing. None of these upgrades need found-in-raid items."
        tiles={tiles.find}
        {...shared}
      >
        {children}
      </TilePanel>
      <TilePanel
        key={`buy ${board.scopeKey}`}
        title="Buy or find"
        note={cost}
        none="Nothing. You have all the other items."
        tiles={tiles.buy}
        isWaiting={status.state === "loading"}
        {...shared}
      >
        {children}
      </TilePanel>
    </div>
  );
}
