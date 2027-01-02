import type { ReactNode, Ref } from "react";
import { Card, Skeleton } from "@tarkov/ui";
import { ListEmpty, ListGroup, ShowAll } from "../lists/list-group.js";
import { isChosen, type Chosen } from "./choice.js";
import { noCrafts } from "./craft-groups.js";
import { nothingFound } from "./groups.js";
import { HideoutRow } from "./hideout-row.js";
import { NoPrices } from "./no-prices.js";
import { openedBy, type HideoutBoardState } from "./use-hideout-board.js";

/** The upgrades, crafts or items the player asked for, in groups. */
export function HideoutList({
  board,
  ref,
  onOpen,
  onDetails,
  onShowAll,
  onRetry,
  children,
}: {
  board: HideoutBoardState;
  ref: Ref<HTMLDivElement>;
  onOpen: (next: Chosen, button: HTMLElement) => void;
  onDetails: () => void;
  onShowAll: () => void;
  onRetry: () => void;
  /** The open row's details, when they go under it. */
  children: ReactNode;
}) {
  const { view, list, shown, inline, isWaiting, part, query, status } = board;
  const isCrafts = part === "crafts";
  return (
    <Card
      ref={ref}
      role="region"
      aria-label={isCrafts ? "Crafts" : "Upgrades"}
      aria-busy={isWaiting || undefined}
      tabIndex={-1}
      className="overflow-hidden outline-none"
    >
      {isCrafts && status.state === "error" && (
        <div className="px-4 py-3.5 text-13 text-[var(--color-muted-foreground)]">
          <NoPrices onRetry={onRetry}>
            No prices right now, so these are by station and show no profit.
          </NoPrices>
        </div>
      )}
      {isWaiting ? (
        <div role="status" aria-label="Loading prices" className="p-4">
          <Skeleton rows={10} height="3rem" />
        </div>
      ) : (
        list.groups.map(({ id, title, note, count, entries }) => (
          <ListGroup key={id} title={title} note={note} count={count}>
            {entries.map((entry) => {
              const isOpen = isChosen(shown, id, entry);
              return (
                <HideoutRow
                  key={entry.slot ?? entry.key}
                  view={view}
                  group={id}
                  entry={entry}
                  isOpen={isOpen}
                  inline={inline}
                  isWaiting={status.state === "loading"}
                  onPress={(button) => onOpen(openedBy(id, entry), button)}
                  onDetails={onDetails}
                >
                  {isOpen && inline ? children : null}
                </HideoutRow>
              );
            })}
          </ListGroup>
        ))
      )}
      {!isWaiting && list.total === 0 && (
        <ListEmpty>{isCrafts ? noCrafts(query) : nothingFound(query)}</ListEmpty>
      )}
      {!isWaiting && list.isCut && <ShowAll total={list.total} onPress={onShowAll} />}
    </Card>
  );
}
