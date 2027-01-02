import { useCallback, useMemo, type RefObject } from "react";
import type { MapDrawing } from "@tarkov/data";
import { cn } from "@tarkov/ui";
import { drawnSize, toFrame } from "./camera.js";
import { MapCard } from "./map-card.js";
import { FloorPicker, ZoomControls } from "./map-controls.js";
import { MapMarks } from "./map-marks.js";
import { coveredBoxes, layOutMarks, type PlacedMark } from "./mark-layout.js";
import { mapMarks } from "./marks.js";
import type { MapBoardState } from "./use-map-board.js";
import { useMapGestures } from "./use-map-gestures.js";

/** Nearer by this much when a few places drawn as one are pressed. */
const NEARER = 2.4;

/** A wide map needs less height than one that is as high as it is wide. */
const heightOf = ({ width, height }: MapDrawing): string =>
  width / height > 1.3 ? "h-[540px]" : "h-[clamp(480px,calc(100vh-262px),740px)]";

/** The drawing with everything on it, to move, zoom and press. */
export function MapFrame({
  board,
  drawing,
  toggle,
}: {
  board: MapBoardState;
  drawing: MapDrawing;
  toggle: RefObject<HTMLButtonElement | null>;
}) {
  const { things, layers, floor, floors, selection, isBig, isPhone, pickMark } = board;
  const { frame, card, view, camera, cardHeight, setCamera, zoom, zoomTo } = board.camera;
  const layer = useMapGestures(frame, { view, camera, isBig, onMove: setCamera, onZoom: zoom });

  const marks = useMemo(
    () =>
      layOutMarks(
        view,
        mapMarks({ view, camera, things: { ...things, drawing }, layers, floor, selection }),
        coveredBoxes(view, { floors: floors.length, card: cardHeight }),
      ),
    [view, camera, things, drawing, layers, floor, selection, floors, cardHeight],
  );
  const onPress = useCallback(
    ({ press, spot }: PlacedMark) => {
      if (press === null) return;
      if ("select" in press) {
        pickMark(press.select, spot, camera.zoom);
        return;
      }
      zoomTo(press.zoomTo, NEARER);
      // The mark that was pressed comes apart.
      frame.current?.focus({ preventScroll: true });
    },
    [pickMark, camera.zoom, zoomTo, frame],
  );

  const size = drawnSize(view, camera.zoom);
  const corner = toFrame(view, camera, { u: 0, v: 0 });
  /** One finger scrolls the page, until there is more of the map than fits. */
  const holdsFinger = isBig || size.height > view.height;
  return (
    <div
      ref={frame}
      tabIndex={-1}
      data-x-scroll=""
      className={cn(
        "relative cursor-grab select-none overflow-clip bg-[var(--color-map)] outline-none active:cursor-grabbing",
        holdsFinger ? "touch-none" : "touch-none max-[43.8125rem]:touch-pan-y",
        isBig
          ? "min-h-0 flex-1"
          : cn(
              heightOf(drawing),
              "max-[62.5rem]:h-[max(min(400px,46vh),12.5rem)] max-[43.8125rem]:h-[16.5rem]",
            ),
      )}
    >
      <div ref={layer} className="absolute inset-0">
        {[...new Set([0, floor])].map((index) => {
          const image = drawing.floors[index]?.image;
          return (
            image && (
              <img
                key={index}
                src={`/maps/${image}`}
                alt=""
                draggable={false}
                className={cn(
                  "pointer-events-none absolute max-w-none",
                  index !== floor && "opacity-50",
                )}
                style={{ left: corner.x, top: corner.y, ...size }}
              />
            )
          );
        })}
        <MapMarks marks={marks} isBig={isBig} onPress={onPress} />
      </div>
      <FloorPicker floors={floors} floor={floor} isPhone={isPhone} onPick={board.pickFloor} />
      <ZoomControls
        isBig={isBig}
        toggle={toggle}
        onZoom={zoom}
        onWhole={board.camera.goHome}
        onToggleBig={board.toggleBig}
      />
      {!isPhone && <MapCard board={board} ref={card} />}
    </div>
  );
}
