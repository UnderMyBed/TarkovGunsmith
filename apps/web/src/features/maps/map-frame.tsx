import { useCallback, useMemo, useState, type MouseEvent, type RefObject } from "react";
import type { MapDrawing } from "@tarkov/data";
import { cn } from "@tarkov/ui";
import { drawnSize, toFrame } from "./camera.js";
import { MapCard } from "./map-card.js";
import { FloorPicker, ZoomControls } from "./map-controls.js";
import { MapMarks } from "./map-marks.js";
import { coveredBoxes, layOutMarks, nearestMark, type PlacedMark } from "./mark-layout.js";
import { mapMarks } from "./marks.js";
import type { MapBoardState } from "./use-map-board.js";
import { useMapGestures, type FingerMoves } from "./use-map-gestures.js";

/** Nearer by this much when a few places drawn as one are pressed. */
const NEARER = 2.4;

/** A wide map needs less height than one that is as high as it is wide. */
const heightOf = ({ width, height }: MapDrawing): string =>
  width / height > 1.3 ? "h-[540px]" : "h-[clamp(480px,calc(100vh-262px),740px)]";

/** The key of the mark that is drawn under the pointer, whose press area may be under another's. */
const keyAt = ({ clientX, clientY }: MouseEvent): string | null =>
  document
    .elementsFromPoint(clientX, clientY)
    // A mark's button is larger than what is drawn in it.
    .map((element) => element.parentElement?.closest("button[data-mark-key]"))
    .find((button) => button != null)
    ?.getAttribute("data-mark-key") ?? null;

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
  const size = drawnSize(view, camera.zoom);
  const corner = toFrame(view, camera, { u: 0, v: 0 });
  /** One finger scrolls the page, until there is more of the map than fits. */
  let finger: FingerMoves = size.width > view.width ? "sideways" : "nothing";
  if (isBig || size.height > view.height) finger = "all";
  const layer = useMapGestures(frame, {
    view,
    camera,
    isBig,
    finger,
    onMove: setCamera,
    onZoom: zoom,
  });
  /** The picture that didn't load. */
  const [failed, setFailed] = useState<string | null>(null);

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
    (pressed: PlacedMark, event: MouseEvent) => {
      let mark = pressed;
      // From the keyboard it is the one with focus.
      if (event.detail > 0 && frame.current !== null) {
        const { left, top } = frame.current.getBoundingClientRect();
        const at = { x: event.clientX - left, y: event.clientY - top };
        const key = keyAt(event);
        mark = marks.find((one) => one.key === key) ?? nearestMark(marks, at) ?? pressed;
      }
      const { press, spot } = mark;
      if (press === null) return;
      if ("select" in press) {
        pickMark(press.select, spot, camera.zoom);
        return;
      }
      zoomTo(press.zoomTo, NEARER);
      // The mark that was pressed comes apart.
      frame.current?.focus({ preventScroll: true });
    },
    [marks, pickMark, camera.zoom, zoomTo, frame],
  );

  return (
    <div
      ref={frame}
      tabIndex={-1}
      data-x-scroll=""
      className={cn(
        "relative cursor-grab select-none overflow-clip bg-[var(--color-map)] outline-none active:cursor-grabbing",
        finger === "all" ? "touch-none" : "touch-pan-y",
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
                onError={() => setFailed(image)}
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
      {failed !== null && drawing.floors.some(({ image }) => image === failed) && (
        <p
          role="status"
          className="pointer-events-none absolute inset-x-4 top-1/2 z-[11] mx-auto w-fit -translate-y-1/2 rounded-[var(--radius)] bg-[var(--color-card)] px-3 py-2 text-center"
        >
          The drawing didn’t load. The places below are still right.
        </p>
      )}
      <FloorPicker floors={floors} floor={floor} isPhone={isPhone} onPick={board.pickFloor} />
      <ZoomControls
        isBig={isBig}
        toggle={toggle}
        onZoom={zoom}
        onWhole={board.showWhole}
        onToggleBig={board.toggleBig}
      />
      {!isPhone && <MapCard board={board} ref={card} />}
    </div>
  );
}
