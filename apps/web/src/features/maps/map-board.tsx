import { useEffect, useRef, type RefObject } from "react";
import type { MapData, QuestData } from "@tarkov/data";
import { Card, cn } from "@tarkov/ui";
import { PAGE } from "../nav/page.js";
import { NotSavedNotice } from "../profile/not-saved-notice.js";
import { BossList } from "./boss-list.js";
import { MapLists } from "./map-lists.js";
import { MapPanel } from "./map-panel.js";
import { MapHeading, MapPicker } from "./map-top.js";
import { MapsFooter } from "./maps-footer.js";
import { useMapBoard, type MapBoardState } from "./use-map-board.js";

/** Gives focus back to what opened the card when the card goes away with it. */
function useCardFocus({ card, camera }: MapBoardState): void {
  const { frame } = camera;
  const opener = useRef<Element | null>(null);
  const isOpen = card !== null;
  useEffect(() => {
    const { activeElement, body } = document;
    if (isOpen) {
      opener.current = activeElement;
      return;
    }
    const from = opener.current;
    opener.current = null;
    if (from === null || (activeElement !== null && activeElement !== body)) return;
    const next = from.isConnected && from !== body ? from : frame.current;
    if (next instanceof HTMLElement) next.focus({ preventScroll: true });
  }, [isOpen, frame]);
}

/** The page once its data is in: the maps to pick from, the map, and the lists beside it. */
export function MapBoardView({
  data,
  quests,
  link,
  title,
}: {
  data: MapData;
  quests: QuestData;
  link: string | undefined;
  title: RefObject<HTMLHeadingElement | null>;
}) {
  const board = useMapBoard(data, quests, link);
  useCardFocus(board);
  const { map, tab } = board;
  const { drawing } = map;
  return (
    <div className={cn(PAGE, "gap-2.5 pt-3 text-15 leading-[1.45]")}>
      <MapPicker board={board} title={title} />
      <NotSavedNotice />
      <MapHeading board={board} />
      {drawing === null ? (
        <>
          <Card className="px-4 py-3.5 text-[var(--color-foreground-2)]">
            There is no drawing of {map.name} we can use yet, so the places are listed without a
            map.
          </Card>
          <div className="mt-1.5 grid grid-cols-[minmax(0,1fr)] items-start gap-4 min-[62.5rem]:grid-cols-2">
            <MapLists board={board} />
            {tab !== "bosses" && (
              <Card role="region" aria-label="Bosses" className="overflow-hidden">
                <h3 className="px-4 pb-1.5 pt-3 font-semibold">Bosses</h3>
                <BossList board={board} />
              </Card>
            )}
          </div>
        </>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 max-[43.8125rem]:gap-3 min-[62.5rem]:grid-cols-[minmax(0,1fr)_360px] min-[80.0625rem]:grid-cols-[minmax(0,1fr)_400px]">
          <MapPanel board={board} drawing={drawing} />
          <MapLists
            // Another map starts its list from the top.
            key={map.slug}
            board={board}
            className={cn(
              "max-[62.5rem]:max-h-none",
              drawing.width / drawing.height > 1.3
                ? "max-h-[590px]"
                : "max-h-[calc(clamp(480px,calc(100vh-262px),740px)+51px)]",
            )}
          />
        </div>
      )}
      <MapsFooter hasDrawing={drawing !== null} dataAsOf={data.dataAsOf} />
    </div>
  );
}
