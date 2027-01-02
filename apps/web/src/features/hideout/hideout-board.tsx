import { useState, type RefObject } from "react";
import type { HideoutData } from "@tarkov/data";
import { Button, Card, Skeleton, cn } from "@tarkov/ui";
import { ChangeMessage } from "../lists/change-message.js";
import { SideCard } from "../lists/details.js";
import { isInSight, useListFocus } from "../lists/use-list-focus.js";
import { useLinkedRow } from "../lists/use-linked-row.js";
import { PAGE } from "../nav/page.js";
import { NotSavedNotice } from "../profile/not-saved-notice.js";
import { ProfileNotice } from "../profile/profile-notice.js";
import { useKeptFocus } from "../profile/use-kept-focus.js";
import { AwayPicker } from "./away-picker.js";
import { levelId, LOOSE_ID, NEXT_ID, rowId, SIDE_ID, WAY_ID, type Chosen } from "./choice.js";
import { HideoutDetails, type DetailActs } from "./hideout-details.js";
import { HideoutFooter } from "./hideout-footer.js";
import { HideoutList } from "./hideout-list.js";
import { HideoutTop } from "./hideout-top.js";
import { ItemTilePanels } from "./item-tile-panels.js";
import type { HideoutLink } from "./link.js";
import { ScopePicker } from "./scope-picker.js";
import { StationLevels } from "./station-levels.js";
import { useHideoutBoard } from "./use-hideout-board.js";

/** The page once its data is in: what to build, get and craft, and the player's levels. */
export function HideoutBoardView({
  data,
  link,
  title,
}: {
  data: HideoutData;
  link: HideoutLink;
  title: RefObject<HTMLHeadingElement | null>;
}) {
  const board = useHideoutBoard(data, link);
  const { list, goTo, goToNext, stay, replace, leave } = useListFocus();
  const { view, part, shown, inline, change, isSearching, isWaiting } = board;
  useLinkedRow(board.linkedIds, goTo, inline ? "start" : "nearest");
  // "Try again" goes away when pressed.
  const [hasRetried, setHasRetried] = useState(false);
  const retried = useKeptFocus<HTMLDivElement>(hasRetried ? board.status.state : "");
  const retry = () => {
    setHasRetried(true);
    board.retryPrices();
  };
  const toDetails = () => document.getElementById(SIDE_ID)?.focus();

  const open = (next: Chosen, button: HTMLElement) => {
    if (button.getAttribute("aria-expanded") === "true") leave(button);
    else stay(button);
    board.toggle(next);
  };
  /** Keeps what was pressed where it is while `act` changes what is above it. */
  const inPlace = (pressed: Element, act: () => void) => {
    stay(pressed);
    act();
  };
  const acts: DetailActs = {
    onTick: (line, pressed) => inPlace(pressed, () => board.tick(line)),
    onCount: (line, next, pressed) => inPlace(pressed, () => board.setCount(line, next)),
    onLevel: (upgrade, level, pressed) =>
      inPlace(pressed, () => board.setLevel(upgrade.station, level, upgrade)),
    onBuild: (upgrade, pressed) => {
      stay(pressed, document.getElementById(rowId("", { kind: "upgrade", key: upgrade.key })));
      board.build(upgrade);
    },
    onAim: (upgrade, isStart) => {
      board.pickScope(isStart ? upgrade.key : "next", upgrade);
      goTo(isStart ? WAY_ID : NEXT_ID, "nearest");
    },
    onGo: (ids) => goTo(ids, inline ? "start" : "nearest"),
  };
  const details = (isInline: boolean) =>
    shown && <HideoutDetails board={board} shown={shown} inline={isInline} {...acts} />;
  const firstRow = () => board.rowAt(0) ?? SIDE_ID;
  const undo = () => {
    const from = change?.from;
    const row = from ? [rowId("", { kind: "upgrade", key: from.key }), LOOSE_ID] : [];
    const isOpen =
      shown?.kind === "upgrade" && view.book.upgrades.get(shown.key)?.station === from?.station;
    const open = isOpen ? document.getElementById(rowId("", shown)) : null;
    // The open row stays where it is, with the level it had. One that went out of sight comes back.
    if (open && isInSight(open) && row[0]) replace(open, row[0]);
    else if (list.current) stay(list.current);
    board.undo();
    goTo(part === "levels" ? levelId(change?.station ?? "") : [...row, firstRow()], "nearest");
  };
  /** Focus goes to the station that was changed, or to the row after one that was built. */
  const closeMessage = () => {
    board.closeChange();
    if (part === "levels") return goTo(levelId(change?.station ?? ""), "nearest");
    const isOpen = change?.keepsFocus && shown?.kind === "upgrade";
    goToNext(isOpen ? [rowId("", shown), LOOSE_ID] : [], "nearest");
  };

  return (
    <div className={cn(PAGE, "text-15 leading-[1.45]")}>
      <HideoutTop
        title={title}
        part={part}
        query={board.query}
        onPart={board.pickPart}
        onQuery={board.setQuery}
      />
      <NotSavedNotice />
      {part === "levels" ? (
        <StationLevels
          view={view}
          isFirstVisit={board.isFirstVisit}
          onPick={(station, level) => board.setLevel(station, level, null)}
          onDone={() => {
            board.pickPart("upgrades");
            window.scrollTo(0, 0);
            title.current?.focus({ preventScroll: true });
          }}
        />
      ) : (
        <>
          {/* A search puts what it finds right under the box. */}
          {!isSearching && (
            <>
              <ProfileNotice>
                Your level isn’t set, so everything counts as unlocked. Set it to see what you can
                build, buy and craft.
              </ProfileNotice>
              {part === "upgrades" && board.isFinished && (
                <p>Your hideout is finished. Every station is at its last level.</p>
              )}
              {part === "upgrades" && !board.isFinished && (
                <ScopePicker
                  view={view}
                  scope={board.scope}
                  onPick={(value) => board.pickScope(value)}
                />
              )}
              {part === "crafts" && (
                <AwayPicker
                  away={board.away}
                  station={board.station}
                  stations={board.stations}
                  onAway={board.pickAway}
                  onStation={board.pickStation}
                />
              )}
            </>
          )}
          <div className="grid items-start gap-4 min-[62.5rem]:grid-cols-[minmax(0,1fr)_360px] min-[80.0625rem]:grid-cols-[minmax(0,1fr)_420px]">
            <div ref={retried} tabIndex={-1} className="flex min-w-0 flex-col gap-4 outline-none">
              {inline && board.isLoose && (
                <Card
                  id={LOOSE_ID}
                  role="region"
                  aria-label="Chosen station"
                  tabIndex={-1}
                  className="border-[var(--color-primary)] p-4 outline-none"
                >
                  {details(false)}
                  <Button
                    variant="secondary"
                    className="mt-2.5 h-11 w-full text-15 font-semibold"
                    onClick={() => {
                      board.close();
                      goTo(board.rowAt(0) ?? [], "nearest");
                    }}
                  >
                    Close
                  </Button>
                </Card>
              )}
              {part === "upgrades" && !isSearching && !board.isFinished && (
                <ItemTilePanels board={board} onOpen={open} onDetails={toDetails} onRetry={retry}>
                  {inline ? details(true) : null}
                </ItemTilePanels>
              )}
              <HideoutList
                board={board}
                ref={list}
                onOpen={open}
                onDetails={toDetails}
                onShowAll={() => {
                  const shownNow = board.list.groups.flatMap(({ entries }) => entries).length;
                  board.showAll();
                  goTo(board.rowAt(shownNow) ?? [], "nearest");
                }}
                onRetry={retry}
              >
                {inline ? details(true) : null}
              </HideoutList>
            </div>
            {!inline && (shown || isWaiting) && (
              <SideCard id={SIDE_ID} label="Details">
                {isWaiting ? <Skeleton rows={6} height="2.5rem" /> : details(false)}
              </SideCard>
            )}
          </div>
        </>
      )}
      {/* A message that doesn't take focus is only read out from a region that was there before it. */}
      <p role="status" className="sr-only">
        {change?.keepsFocus && change.told.text}
      </p>
      {change && (
        <ChangeMessage
          change={change.told}
          isStored={board.isStored}
          keepsFocus={change.keepsFocus}
          onUndo={undo}
          onClose={closeMessage}
        />
      )}
      <HideoutFooter
        gate={view.gate}
        prices={board.status}
        lacksQuests={board.lacksQuests}
        dataAsOf={data.dataAsOf}
      />
    </div>
  );
}
