import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { dragCamera, drawnSize, type Camera, type Point, type View } from "./camera.js";

/** Marks what lies over the map and takes its own presses. */
export const OVER_MAP = { "data-over-map": "" };

/** A press that moves less than this, in pixels, is a press. */
const STILL = 5;
/** The click that ends a drag comes within this many milliseconds, if one does. */
const CLICK_COMES = 50;

/** What one finger does to the map. What it doesn't do is the page's, to scroll with. */
export type FingerMoves = "nothing" | "sideways" | "all";

interface Handlers {
  readonly view: View;
  readonly camera: Camera;
  /** Whether the wheel zooms without a key held or a press on the map first. */
  readonly isBig: boolean;
  readonly finger: FingerMoves;
  readonly onMove: (camera: Camera) => void;
  readonly onZoom: (times: number, at: Point) => void;
}

/**
 * Moves the map with the mouse or a finger and zooms it with the wheel or two fingers. While it is
 * dragged only the layer it returns moves, as one picture: what is on it is laid out again when it
 * is let go.
 */
export function useMapGestures(
  frame: RefObject<HTMLDivElement | null>,
  handlers: Handlers,
): RefObject<HTMLDivElement | null> {
  const layer = useRef<HTMLDivElement>(null);
  const latest = useRef(handlers);
  useLayoutEffect(() => {
    latest.current = handlers;
  });
  // The new camera is drawn without the drag that led to it.
  useLayoutEffect(() => {
    if (layer.current) layer.current.style.transform = "";
  }, [handlers.camera]);

  useEffect(() => {
    const element = frame.current;
    if (element === null) return;
    const fingers = new Map<number, Point>();
    /** A drag of one pointer: where it and the camera began, and the camera now. */
    let drag: { at: Point; from: Camera; to: Camera } | null = null;
    /** Whether the presses so far moved the map, so that letting go presses nothing. */
    let hasMoved = false;
    let forgets: ReturnType<typeof setTimeout> | undefined;
    let apart = 0;
    /** The wheel zooms once the map has been pressed, until the mouse leaves. */
    let isTaken = false;

    const inFrame = ({ x, y }: Point): Point => {
      const { left, top } = element.getBoundingClientRect();
      return { x: x - left, y: y - top };
    };
    const endDrag = () => {
      const { camera, onMove } = latest.current;
      if (drag !== null && drag.to !== drag.from && drag.from === camera) onMove(drag.to);
      drag = null;
    };
    const lift = (event: PointerEvent) => {
      if (!fingers.delete(event.pointerId)) return;
      endDrag();
      apart = 0;
      clearTimeout(forgets);
      if (fingers.size === 0) forgets = setTimeout(() => (hasMoved = false), CLICK_COMES);
    };

    const onDown = (event: PointerEvent) => {
      clearTimeout(forgets);
      if (fingers.size === 0) hasMoved = false;
      if (event.target instanceof Element && event.target.closest("[data-over-map]")) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      isTaken = event.pointerType === "mouse";
      endDrag();
      const at = { x: event.clientX, y: event.clientY };
      fingers.set(event.pointerId, at);
      apart = 0;
      const { camera, finger } = latest.current;
      const isHeld = event.pointerType === "mouse" || finger !== "nothing";
      if (fingers.size === 1 && isHeld) drag = { at, from: camera, to: camera };
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!fingers.has(event.pointerId)) return;
      const isMouse = event.pointerType === "mouse";
      // Let go outside the map, before the drag had taken hold of the pointer.
      if (isMouse && event.buttons === 0) {
        lift(event);
        return;
      }
      const at = { x: event.clientX, y: event.clientY };
      fingers.set(event.pointerId, at);
      const [one, other] = [...fingers.values()];
      if (one !== undefined && other !== undefined) {
        hasMoved = true;
        const now = Math.hypot(one.x - other.x, one.y - other.y);
        const middle = inFrame({ x: (one.x + other.x) / 2, y: (one.y + other.y) / 2 });
        if (apart > 0) latest.current.onZoom(now / apart, middle);
        apart = now;
        return;
      }
      if (drag === null) return;
      const { view, camera, finger } = latest.current;
      // Zoomed while it was held: it goes on from there.
      if (drag.from !== camera) drag = { at, from: camera, to: camera };
      const by = { x: at.x - drag.at.x, y: at.y - drag.at.y };
      const isSideways = !isMouse && finger === "sideways";
      if (!hasMoved) {
        if (Math.hypot(by.x, by.y) < STILL) return;
        if (isSideways && Math.abs(by.x) <= Math.abs(by.y)) {
          // The page's to scroll.
          drag = null;
          return;
        }
        hasMoved = true;
        element.setPointerCapture(event.pointerId);
      }
      const { from } = drag;
      drag.to = dragCamera(view, from, isSideways ? { x: by.x, y: 0 } : by);
      const { width, height } = drawnSize(view, from.zoom);
      if (layer.current) {
        const x = (from.u - drag.to.u) * width;
        const y = (from.v - drag.to.v) * height;
        layer.current.style.transform = `translate(${x}px, ${y}px)`;
      }
    };
    /** The browser took the finger over, to scroll the page: the map is where it was. */
    const onCancel = (event: PointerEvent) => {
      if (!fingers.has(event.pointerId)) return;
      drag = null;
      if (layer.current) layer.current.style.transform = "";
      lift(event);
    };
    const onClick = (event: MouseEvent) => {
      if (!hasMoved) return;
      event.stopPropagation();
      event.preventDefault();
      hasMoved = false;
    };
    const onWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey || isTaken || latest.current.isBig)) return;
      event.preventDefault();
      if (drag !== null && hasMoved) return;
      const lines = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
      const at = inFrame({ x: event.clientX, y: event.clientY });
      latest.current.onZoom(Math.exp(-event.deltaY * lines * 0.0016), at);
    };
    const onLeave = () => {
      isTaken = false;
    };

    const stop = new AbortController();
    const { signal } = stop;
    element.addEventListener("pointerdown", onDown, { signal });
    element.addEventListener("pointermove", onPointerMove, { signal });
    element.addEventListener("pointerup", lift, { signal });
    element.addEventListener("pointercancel", onCancel, { signal });
    element.addEventListener("pointerleave", onLeave, { signal });
    element.addEventListener("click", onClick, { signal, capture: true });
    element.addEventListener("wheel", onWheel, { signal, passive: false });
    return () => stop.abort();
  }, [frame]);
  return layer;
}
