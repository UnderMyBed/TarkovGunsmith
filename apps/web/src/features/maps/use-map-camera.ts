import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MapDrawing, MapSpot } from "@tarkov/data";
import {
  clampCamera,
  frameSpots,
  freeBox,
  homeCamera,
  isInside,
  nudgeTo,
  toFrame,
  zoomCamera,
  type Camera,
  type HomeSpot,
  type Point,
  type View,
} from "./camera.js";
import { coveredBoxes } from "./mark-layout.js";

/** The frame before it is measured, and where nothing can be. */
const UNMEASURED = { width: 952, height: 620 };

/** A wish to have spots in view, once the card that comes with them is drawn. */
type Wish =
  /** All of them, as near as `most`. */
  | { readonly spots: readonly MapSpot[]; readonly most: number }
  /** As it is, moved just enough. */
  | { readonly nudge: MapSpot };

/** What part of a map shows, and how large the frame and the card over it are. */
export function useMapCamera({
  drawing,
  isPhone,
  floors,
  homeSpots,
  shown,
  cardContent,
}: {
  drawing: MapDrawing | null;
  isPhone: boolean;
  /** How many floors there are to choose from. */
  floors: number;
  /** What to have in view at first on a phone, where there is little room. */
  homeSpots: readonly HomeSpot[];
  /** Where the chosen thing is, which stays in view when the frame changes size. */
  shown: readonly MapSpot[];
  /** What the card says: its height goes by it. */
  cardContent: unknown;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState(UNMEASURED);
  const [cardHeight, setCardHeight] = useState(0);
  /** `null` for the whole map, whatever its size. */
  const [chosen, setChosen] = useState<Camera | null>(null);
  const [wish, setWish] = useState<Wish | null>(null);

  const aspect = drawing === null ? 1 : drawing.width / drawing.height;
  const view = useMemo<View>(() => ({ aspect, isPhone, ...size }), [aspect, isPhone, size]);
  const home = useMemo(
    () => homeCamera(view, homeSpots, coveredBoxes(view, { floors, card: 0 })),
    [view, homeSpots, floors],
  );
  const camera = chosen ?? home;

  useLayoutEffect(() => {
    const element = frame.current;
    if (element === null) return;
    const measure = () => {
      const { offsetWidth: width, offsetHeight: height } = element;
      if (width === 0) return;
      setSize((was) => (was.width === width && was.height === height ? was : { width, height }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [drawing]);

  // Before the browser paints, so that the card never covers what it is about.
  const seen = useRef(view);
  useLayoutEffect(() => {
    const height = card.current?.offsetHeight ?? 0;
    const hasResized = seen.current !== view;
    seen.current = view;
    setCardHeight(height);
    setWish(null);
    const free = freeBox(view, { hasFloors: floors > 1, card: height });
    setChosen((now) => {
      const from = now ?? home;
      if (wish !== null && "nudge" in wish) return nudgeTo(view, from, wish.nudge, free);
      if (wish !== null) return frameSpots(view, from, wish.spots, free, wish.most);
      const isLost = hasResized && shown.some((spot) => !isInside(toFrame(view, from, spot), free));
      return isLost ? frameSpots(view, from, shown, free, from.zoom) : now;
    });
  }, [wish, view, floors, home, shown, cardContent]);

  const change = useCallback(
    (to: (now: Camera) => Camera) => setChosen((now) => to(now ?? home)),
    [home],
  );
  return {
    frame,
    card,
    view,
    camera,
    /** How much of the frame's bottom the card is over. */
    cardHeight,
    wish: setWish,
    goHome: () => setChosen(null),
    setCamera: useCallback((to: Camera) => setChosen(to), []),
    zoom: useCallback(
      (times: number, at?: Point) => change((now) => zoomCamera(view, now, times, at)),
      [change, view],
    ),
    /** Goes nearer to a spot, which then is in the middle. */
    zoomTo: useCallback(
      ({ u, v }: MapSpot, times: number) =>
        change((now) => clampCamera(view, { ...zoomCamera(view, now, times), u, v })),
      [change, view],
    ),
  };
}
