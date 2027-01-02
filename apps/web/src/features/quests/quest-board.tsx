import { useMemo, useRef, type RefObject } from "react";
import type { Quest, QuestData } from "@tarkov/data";
import { Input, cn } from "@tarkov/ui";
import { ChangeMessage, MessageButton } from "../lists/change-message.js";
import { SideCard } from "../lists/details.js";
import { useListFocus } from "../lists/use-list-focus.js";
import { useLinkedRow } from "../lists/use-linked-row.js";
import { PageTitle } from "../nav/page-title.js";
import { PAGE } from "../nav/page.js";
import { NotSavedNotice } from "../profile/not-saved-notice.js";
import { ProfileNotice } from "../profile/profile-notice.js";
import { FirstVisit } from "./first-visit.js";
import type { QuestLink } from "./link.js";
import { MapPicker } from "./map-picker.js";
import { QuestDetailsPanel } from "./quest-details.js";
import { QuestsFooter } from "./quests-footer.js";
import { QuestList } from "./quest-list.js";
import { keepTiles, takeText, takeTiles, type QuestTile } from "./raid.js";
import { RaidTiles } from "./raid-tiles.js";
import { questRowId } from "./row.js";
import { useQuestBoard } from "./use-quest-board.js";

/** The page once its data is in: a map, what to bring and keep, and the quests. */
export function QuestBoardView({
  data,
  link,
  title,
}: {
  data: QuestData;
  link: QuestLink;
  title: RefObject<HTMLHeadingElement | null>;
}) {
  const board = useQuestBoard(data, link);
  const { list, goTo, goToNext, stay } = useListFocus();
  const { view, map, shown, details, change, inline, linked } = board;
  useLinkedRow(
    linked === null ? null : [questRowId({ slug: linked })],
    goTo,
    inline ? "start" : "nearest",
  );
  const take = useMemo(() => takeTiles(view, map), [view, map]);
  const keep = useMemo(() => keepTiles(view), [view]);
  const text = takeText(view, map);
  const side = useRef<HTMLDivElement>(null);

  const reveal = (quest: Quest) => {
    board.reveal(quest);
    goTo(questRowId(quest), inline ? "start" : "nearest");
  };
  const openTile = ({ quests: [quest] }: QuestTile) => quest && reveal(quest);
  const panel = shown && details && (
    <QuestDetailsPanel
      quest={shown}
      details={details}
      inline={inline}
      onAct={(act, pressed) => {
        stay(pressed, document.getElementById(questRowId(shown)));
        board[act](shown);
      }}
      onCount={(step, next, pressed) => {
        stay(pressed);
        board.setCount(shown, step, next);
      }}
      onOpen={reveal}
    />
  );

  return (
    <div className={cn(PAGE, "text-15 leading-[1.45]")}>
      <div className="flex items-center justify-between gap-x-4 gap-y-3 max-[21.625rem]:flex-wrap">
        <PageTitle ref={title}>Quests</PageTitle>
        {/* At 16 px on phones: an iPhone zooms in on a smaller box. */}
        <Input
          type="search"
          aria-label="Search all quests"
          placeholder="Search all quests"
          value={board.board.query}
          onChange={(e) => board.setQuery(e.target.value)}
          className="h-11 w-[300px] max-[43.8125rem]:w-[190px] max-[21.625rem]:w-full max-[43.8125rem]:text-base"
        />
      </div>
      <NotSavedNotice />
      {/* A search puts what it finds right under the box. */}
      {!board.isSearching && (
        <>
          <ProfileNotice>
            Your level isn’t set, so this page doesn’t check levels. Set it to see which quests you
            can start.
          </ProfileNotice>
          {board.isFirstVisit && <FirstVisit />}
          {view.yours.length > 0 && (
            <>
              <MapPicker
                maps={board.maps}
                map={map}
                total={view.yours.length}
                onPick={board.pickMap}
              />
              <div className="grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-4 max-[43.8125rem]:grid-cols-1">
                <RaidTiles
                  key={map}
                  title={text.title}
                  none={text.none}
                  tiles={take}
                  first={12}
                  firstOnPhone={12}
                  onOpen={openTile}
                />
                <RaidTiles
                  title="Keep if you find it"
                  none="None of your quests need found-in-raid items."
                  tiles={keep}
                  first={6}
                  firstOnPhone={3}
                  onOpen={openTile}
                />
              </div>
            </>
          )}
        </>
      )}
      <div className="grid items-start gap-4 min-[62.5rem]:grid-cols-[minmax(0,1fr)_360px] min-[80.0625rem]:grid-cols-[minmax(0,1fr)_420px]">
        <QuestList
          board={board}
          ref={list}
          onPress={(quest, button) => {
            if (inline) stay(button);
            board.toggle(quest);
          }}
          onAdd={(quest, button) => {
            stay(button);
            board.add(quest);
          }}
          onDetails={() => side.current?.focus()}
          onShowAll={(next) => {
            board.showAll();
            goTo(questRowId(next), "nearest");
          }}
        >
          {inline ? panel : null}
        </QuestList>
        {!inline && panel && (
          <SideCard ref={side} label="Chosen quest">
            {panel}
          </SideCard>
        )}
      </div>
      {change && (
        <ChangeMessage
          change={change.told}
          isStored={board.isStored}
          onUndo={() => {
            if (list.current) stay(list.current);
            board.undo();
            goTo(questRowId(change.quest), "nearest");
          }}
          onClose={() => {
            board.closeChange();
            goToNext([questRowId(change.quest)], "nearest");
          }}
        >
          {change.told.opened.length > 0 && (
            <MessageButton onPress={() => board.add(...change.told.opened)}>
              {change.told.opened.length === 1 ? "Add it" : "Add them"}
            </MessageButton>
          )}
        </ChangeMessage>
      )}
      <QuestsFooter
        hasProfile={board.hasProfile}
        checksQuests={board.checksQuests}
        dataAsOf={data.dataAsOf}
      />
    </div>
  );
}
