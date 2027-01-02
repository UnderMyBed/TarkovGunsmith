import { DRAWINGS, type Alignment, type Area, type DrawingFloor } from "./drawings.js";
import type { MapDrawing, MapSpot } from "./types.js";

/** A position in the game, in metres. `y` is the height. */
export interface Position {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Puts positions of one map on its drawing. */
export interface Projector {
  readonly drawing: MapDrawing | null;
  readonly spot: (at: Position) => MapSpot;
  /** As {@link spot}, for a way out: on the ground unless it is underground. */
  readonly exitSpot: (at: Position) => MapSpot;
}

/** Four decimals, which is a few centimetres to a quarter of a metre. */
const rounded = (value: number): number => Math.round(value * 10_000) / 10_000 + 0;

const between = (value: number, a: number, b: number): boolean =>
  Math.min(a, b) <= value && value <= Math.max(a, b);

const isIn = ({ x, z }: Position, [[x0, z0], [x1, z1]]: Area): boolean =>
  between(x, x0, x1) && between(z, z0, z1);

const isOn = (at: Position, floor: DrawingFloor): boolean =>
  floor.extents.some(
    ({ height: [from, to], within }) =>
      from <= at.y && at.y < to && (within === undefined || within.some((area) => isIn(at, area))),
  );

/** Where `x`, `z` is on the drawing, which is centred in its bounds at its own proportions. */
function placer({ rotation, bounds, viewBox: [width, height] }: Alignment) {
  const angle = (rotation * Math.PI) / 180;
  const turn = (x: number, z: number) => ({
    x: x * Math.cos(angle) - z * Math.sin(angle),
    y: -(x * Math.sin(angle) + z * Math.cos(angle)),
  });
  const corners = bounds.map(([x, z]) => turn(x, z));
  const left = Math.min(...corners.map((corner) => corner.x));
  const top = Math.min(...corners.map((corner) => corner.y));
  const across = Math.max(...corners.map((corner) => corner.x)) - left;
  const down = Math.max(...corners.map((corner) => corner.y)) - top;
  const scale = Math.min(across / width, down / height);
  return {
    metres: Math.round(scale * width),
    at: ({ x, z }: Position) => {
      const turned = turn(x, z);
      return {
        u: rounded((turned.x - left - (across - width * scale) / 2) / scale / width),
        v: rounded((turned.y - top - (down - height * scale) / 2) / scale / height),
      };
    },
  };
}

/** The projector of a map, by slug. A map without a drawing has every spot at 0. */
export function projector(slug: string): Projector {
  const alignment = DRAWINGS[slug];
  if (alignment === undefined) {
    const nowhere = () => ({ u: 0, v: 0, floor: 0 });
    return { drawing: null, spot: nowhere, exitSpot: nowhere };
  }
  const { floors, ground, width, height } = alignment;
  const { metres, at } = placer(alignment);
  const spot = (position: Position): MapSpot => ({
    ...at(position),
    floor: floors.reduce((last, floor, index) => (isOn(position, floor) ? index + 1 : last), 0),
  });
  return {
    drawing: {
      width,
      height,
      metres,
      floors: [
        { name: "Ground", image: ground },
        ...floors.map(({ name, image }) => ({ name, image })),
      ],
    },
    spot,
    exitSpot: (position) => {
      const found = spot(position);
      return floors[found.floor - 1]?.underground ? found : { ...found, floor: 0 };
    },
  };
}
