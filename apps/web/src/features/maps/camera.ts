/** Where the player looks: the spot of the drawing in the middle, and how far it is zoomed in. */
export interface Camera {
  /** 1 shows the whole drawing. */
  readonly zoom: number;
  readonly u: number;
  readonly v: number;
}

/** What a camera is turned into pixels with. */
export interface View {
  /** The drawing's width over its height. */
  readonly aspect: number;
  /** The frame the map is seen through, in pixels. */
  readonly width: number;
  readonly height: number;
  /** Has the card under the map, and little room around the drawing. */
  readonly isPhone: boolean;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A part of the frame, in pixels from its top left. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

type Spot = Pick<Camera, "u" | "v">;

const MOST_ZOOM = 8;
/** The zoom buttons' side is kept free by showing the drawing this much to the left. */
const SHIFT = 18;

const between = (low: number, value: number, high: number) => Math.min(Math.max(value, low), high);

const middleX = ({ width, isPhone }: View) => width / 2 - (isPhone ? 0 : SHIFT);

/** The size of the whole drawing in pixels. */
export function drawnSize(view: View, zoom: number): { width: number; height: number } {
  const { aspect, width, height, isPhone } = view;
  const edge = isPhone ? 14 : 26;
  const room = width - 2 * edge - (isPhone ? 0 : 2 * SHIFT);
  const whole = Math.max(1, Math.min(room, (height - 2 * edge) * aspect)) * zoom;
  return { width: whole, height: whole / aspect };
}

/** Where a spot of the drawing is in the frame. */
export function toFrame(view: View, { zoom, u, v }: Camera, spot: Spot): Point {
  const size = drawnSize(view, zoom);
  return {
    x: middleX(view) + (spot.u - u) * size.width,
    y: view.height / 2 + (spot.v - v) * size.height,
  };
}

/** Keeps an edge of the drawing from going further in than `edge` pixels past the frame's middle. */
function clampAxis(at: number, size: number, frame: number, from: number): number {
  if (size + 80 <= frame) return 0.5;
  const margin = (frame < 600 ? 120 : 150) / size;
  const half = frame / 2 / size;
  return between(Math.min(half - margin, from), at, Math.max(1 - half + margin, from));
}

/**
 * Keeps the drawing in the frame. `from` is where a drag began: a place shown at the drawing's
 * edge can be out of bounds already, and mustn't jump when it is taken hold of.
 */
export function clampCamera(view: View, camera: Camera, from?: Camera): Camera {
  const size = drawnSize(view, camera.zoom);
  return {
    zoom: camera.zoom,
    u: clampAxis(camera.u, size.width, view.width, from?.u ?? 0.5),
    v: clampAxis(camera.v, size.height, view.height, from?.v ?? 0.5),
  };
}

/** The camera after the map is dragged by some pixels. */
export function dragCamera(view: View, from: Camera, by: Point): Camera {
  const size = drawnSize(view, from.zoom);
  return clampCamera(
    view,
    { zoom: from.zoom, u: from.u - by.x / size.width, v: from.v - by.y / size.height },
    from,
  );
}

/** Zooms with the spot at `at` staying where it is, or the one in the middle. */
export function zoomCamera(view: View, camera: Camera, times: number, at?: Point): Camera {
  const x = (at?.x ?? middleX(view)) - middleX(view);
  const y = (at?.y ?? view.height / 2) - view.height / 2;
  const was = drawnSize(view, camera.zoom);
  const zoom = between(1, camera.zoom * times, MOST_ZOOM);
  const is = drawnSize(view, zoom);
  return clampCamera(view, {
    zoom,
    u: camera.u + x / was.width - x / is.width,
    v: camera.v + y / was.height - y / is.height,
  });
}

export const isFullyZoomed = ({ zoom }: Camera): boolean => zoom >= MOST_ZOOM - 0.5;

/**
 * The whole map. On a phone a wide one is as high as the frame instead, around `spots`.
 */
export function homeCamera(view: View, spots: readonly Spot[]): Camera {
  const whole: Camera = { zoom: 1, u: 0.5, v: 0.5 };
  const { height } = drawnSize(view, 1);
  if (!view.isPhone || height >= view.height * 0.8) return whole;
  const u = spots.length === 0 ? 0.5 : spots.reduce((sum, spot) => sum + spot.u, 0) / spots.length;
  return clampCamera(view, { zoom: Math.min(1.8, (view.height - 20) / height), u, v: 0.5 });
}

/** The part of the frame with neither controls nor the card over it. */
export function freeBox(
  view: View,
  { hasFloors, card }: { hasFloors: boolean; card: number },
): Box {
  const { width, height, isPhone } = view;
  return isPhone
    ? { left: 24, right: width - 94, top: 62, bottom: height - 26 }
    : { left: hasFloors ? 130 : 40, right: width - 84, top: 40, bottom: height - card - 24 };
}

export const isInside = ({ x, y }: Point, { left, top, right, bottom }: Box): boolean =>
  x >= left && x <= right && y >= top && y <= bottom;

/** Shows all of `spots` inside `free`, no nearer than `most`. */
export function frameSpots(
  view: View,
  camera: Camera,
  spots: readonly Spot[],
  free: Box,
  most: number,
): Camera {
  if (spots.length === 0) return camera;
  const [us, vs] = [spots.map(({ u }) => u), spots.map(({ v }) => v)];
  const [left, right] = [Math.min(...us), Math.max(...us)];
  const [top, bottom] = [Math.min(...vs), Math.max(...vs)];
  const whole = drawnSize(view, 1);
  const fits = Math.min(
    (free.right - free.left) / ((right - left) * whole.width || 1),
    (free.bottom - free.top) / ((bottom - top) * whole.height || 1),
  );
  const zoom = between(1, fits, most);
  const size = drawnSize(view, zoom);
  return {
    zoom,
    u: (left + right) / 2 - ((free.left + free.right) / 2 - middleX(view)) / size.width,
    v: (top + bottom) / 2 - ((free.top + free.bottom) / 2 - view.height / 2) / size.height,
  };
}

/** Moves the map no more than it takes to have `spot` inside `free`. */
export function nudgeTo(view: View, camera: Camera, spot: Spot, free: Box): Camera {
  const { x, y } = toFrame(view, camera, spot);
  const size = drawnSize(view, camera.zoom);
  return {
    zoom: camera.zoom,
    u: camera.u + (x - between(free.left, x, free.right)) / size.width,
    v: camera.v + (y - between(free.top, y, free.bottom)) / size.height,
  };
}
