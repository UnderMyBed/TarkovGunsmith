import type { MapDrawing } from "@tarkov/data";

/** A place to go, and the numbers of the quests it is for. */
export interface RaidPlace {
  readonly u: number;
  readonly v: number;
  readonly quests: readonly number[];
}

/** One pin, for every quest done near it. */
export interface RaidPin {
  /** In percent of the picture. */
  readonly x: number;
  readonly y: number;
  /** "1, 5". */
  readonly label: string;
}

/** The part of a drawing that shows some places. Sides are in percent of the picture's own. */
export interface MapCrop {
  /** The picture's width over its height. */
  readonly aspect: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly pins: readonly RaidPin[];
}

const WIDEST = 1.6;
const NARROWEST = 1.2;
/** Of the drawing's width: room around the places, and the least to show of it. */
const MARGIN = 0.14;
const LEAST_WIDTH = 0.45;
const LEAST_HEIGHT = 0.3;

/** Where a window starts that is centred as far as the whole allows. */
const startOf = (centre: number, window: number, whole: number): number =>
  window >= whole
    ? (whole - window) / 2
    : Math.min(Math.max(centre - window / 2, 0), whole - window);

/** Crops a drawing to some places, at least one. Lengths are in widths of the drawing. */
export function cropMap(
  { width, height }: Pick<MapDrawing, "width" | "height">,
  places: readonly RaidPlace[],
): MapCrop {
  const ratio = width / height;
  const aspect = Math.min(WIDEST, Math.max(NARROWEST, ratio));
  const across = places.map(({ u }) => u);
  const down = places.map(({ v }) => v / ratio);
  const [x0, x1] = [Math.min(...across), Math.max(...across)];
  const [y0, y1] = [Math.min(...down), Math.max(...down)];
  const needsWidth = Math.max(x1 - x0 + MARGIN, LEAST_WIDTH);
  const needsHeight = Math.max(y1 - y0 + MARGIN, LEAST_HEIGHT);
  const shownWidth = Math.max(needsWidth, needsHeight * aspect);
  const shownHeight = shownWidth / aspect;
  const left = startOf((x0 + x1) / 2, shownWidth, 1);
  const top = startOf((y0 + y1) / 2, shownHeight, 1 / ratio);
  return {
    aspect,
    left: (-left / shownWidth) * 100,
    top: (-top / shownHeight) * 100,
    width: 100 / shownWidth,
    pins: pinsOf(
      places.map(({ u, v, quests }) => ({
        x: ((u - left) / shownWidth) * 100,
        y: ((v / ratio - top) / shownHeight) * 100,
        quests,
      })),
      aspect,
    ),
  };
}

/** Pins that would touch on a phone are one, with each quest's number once. */
function pinsOf(
  spots: readonly { x: number; y: number; quests: readonly number[] }[],
  aspect: number,
): RaidPin[] {
  const pins: { x: number; y: number; quests: Set<number> }[] = [];
  for (const { x, y, quests } of spots) {
    if (quests.length === 0) continue;
    const near = pins.find(
      (pin) => Math.abs(pin.x - x) < 7 + 4 * pin.quests.size && Math.abs(pin.y - y) / aspect < 7.5,
    );
    if (near === undefined) pins.push({ x, y, quests: new Set(quests) });
    else for (const quest of quests) near.quests.add(quest);
  }
  return pins.map(({ x, y, quests }) => ({
    x,
    y,
    label: [...quests].sort((a, b) => a - b).join(", "),
  }));
}
