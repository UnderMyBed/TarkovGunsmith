import type { Box, View } from "./camera.js";
import type { Mark } from "./marks.js";

/** A mark where it is drawn, with its label if that found room. */
export interface PlacedMark extends Mark {
  /** From the mark back to the real spot, when it had to step aside. */
  readonly line: { readonly length: number; readonly degrees: number } | null;
  /** Where the label's top left is, from the middle of the mark. */
  readonly label: string;
  readonly labelAt: { readonly x: number; readonly y: number } | null;
  /** Whether the player sees it, or has to drag the map for it. */
  readonly isInView: boolean;
}

const LABEL_HEIGHT = 20;
/** Of a label's text, in pixels. */
const LABEL_SIZE = 12.5;
const LABEL_SIZE_ON_PHONE = 12;

/** How wide characters of Chivo are, as a part of their size, in groups. No less than they are. */
const WIDTHS: readonly (readonly [RegExp, number])[] = [
  [/[ '’|,.:;!ijl]/, 0.29],
  [/[()[\]ft-]/, 0.38],
  [/["*Irz]/, 0.5],
  [/[mw@%]/, 0.9],
  [/[MW]/, 0.97],
  [/[A-Z&#]/, 0.7],
];
const textWidth = (text: string, size: number): number =>
  [...text].reduce((sum, one) => sum + (WIDTHS.find(([of]) => of.test(one))?.[1] ?? 0.62), 0) *
  size;
const DIRECTIONS = [-90, 90, 0, 180, -45, 45, 135, -135].map(
  (degrees) => (degrees * Math.PI) / 180,
);
const STEPS = [28, 42];

const meets = (a: Box, b: Box) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

const around = ({ x, y, radius }: Pick<Mark, "x" | "y" | "radius">): Box => ({
  left: x - radius,
  top: y - radius,
  right: x + radius,
  bottom: y + radius,
});

/** The mark to press that is nearest to a point of the frame. */
export function nearestMark(
  marks: readonly PlacedMark[],
  { x, y }: Pick<Mark, "x" | "y">,
): PlacedMark | undefined {
  const away = (mark: Mark) => {
    // A mark with several numbers is wide and low.
    const high = mark.kind === "quest" ? 13 : mark.radius;
    return Math.hypot(
      Math.max(0, Math.abs(mark.x - x) - mark.radius),
      Math.max(0, Math.abs(mark.y - y) - high),
    );
  };
  return marks
    .filter(({ press }) => press !== null)
    .reduce<PlacedMark | undefined>(
      (best, mark) => (best === undefined || away(mark) < away(best) ? mark : best),
      undefined,
    );
}

/** The parts of the frame that the controls and the card are over. */
export function coveredBoxes(
  { width, height, isPhone }: View,
  { floors, card }: { floors: number; card: number },
): Box[] {
  const boxes: Box[] = [{ left: width - 64, top: 0, right: width, bottom: 192 }];
  if (floors > 1) {
    boxes.push(
      isPhone
        ? { left: 0, top: 0, right: 150, bottom: 60 }
        : { left: 0, top: 0, right: 112, bottom: floors * 44 + 14 },
    );
  }
  if (card > 0 && !isPhone) {
    boxes.push({ left: 0, top: height - card - 14, right: 462, bottom: height });
  }
  return boxes;
}

type Moved = Mark & { line: PlacedMark["line"] };

const first = (a: Mark, b: Mark) => Number(b.isOn) - Number(a.isOn) || a.rank - b.rank;

/** Moves marks that would cover another a step aside, the less important ones. */
function stepAside(marks: readonly Mark[]): Moved[] {
  const placed: Moved[] = marks
    .filter((mark) => !mark.canMove && mark.kind !== "stash")
    .map((mark) => ({ ...mark, line: null }));
  // A wide mark is low, so more fits above and under it than beside it.
  const isFree = (x: number, y: number, radius: number) =>
    !placed.some(
      (other) =>
        Math.hypot(other.x - x, (other.y - y) * (other.radius > 14 ? 1.5 : 1)) <
        other.radius + radius - 3,
    );
  for (const mark of marks.filter(({ canMove }) => canMove).sort(first)) {
    const { x, y, radius } = mark;
    const aside = isFree(x, y, radius)
      ? undefined
      : STEPS.flatMap((step) =>
          DIRECTIONS.map((angle) => ({
            x: x + step * Math.cos(angle),
            y: y + step * Math.sin(angle),
          })),
        ).find((at) => isFree(at.x, at.y, radius));
    placed.push(
      aside === undefined
        ? { ...mark, line: null }
        : {
            ...mark,
            ...aside,
            line: {
              length: Math.hypot(x - aside.x, y - aside.y),
              degrees: (Math.atan2(y - aside.y, x - aside.x) * 180) / Math.PI,
            },
          },
    );
  }
  return [
    ...marks.filter(({ kind }) => kind === "stash").map((mark) => ({ ...mark, line: null })),
    ...placed,
  ];
}

/**
 * Where everything on the map is drawn. Labels go where there is room, short ones if the long one
 * doesn't fit, and never over a mark, each other or `covered`. The chosen one's always shows, over
 * marks if it must. What is just outside the frame is laid out too, for when it is dragged in.
 */
export function layOutMarks(
  view: View,
  marks: readonly Mark[],
  covered: readonly Box[],
): PlacedMark[] {
  const { width, height, isPhone } = view;
  const isNear = ({ x, y }: Mark) =>
    x > -width / 2 && y > -height / 2 && x < width * 1.5 && y < height * 1.5;
  const placed = stepAside(marks.filter(isNear));
  const boxes = placed
    .filter(({ kind }) => kind !== "stash")
    .map((mark) => ({ mark, box: around(mark) }));
  const taken = [...covered];
  const labels = new Map<Moved, { text: string; x: number; y: number }>();
  const frame: Box = { left: 0, top: 0, right: width, bottom: height };
  const isSeen = ({ x, y }: Mark) => x > -20 && y > -20 && x < width + 20 && y < height + 20;

  const tryLabel = (mark: Moved, text: string, overMarks = false): boolean => {
    if (text === "") return false;
    const bolder = mark.isOn ? 1.04 : 1;
    const long = textWidth(text, isPhone ? LABEL_SIZE_ON_PHONE : LABEL_SIZE) * bolder + 12;
    const gap = mark.radius + 3;
    const at = [
      { x: gap, y: -LABEL_HEIGHT / 2 },
      { x: -gap - long, y: -LABEL_HEIGHT / 2 },
      { x: -long / 2, y: -gap - LABEL_HEIGHT },
      { x: -long / 2, y: gap },
    ].find(({ x, y }) => {
      const box: Box = {
        left: mark.x + x,
        top: mark.y + y,
        right: mark.x + x + long,
        bottom: mark.y + y + LABEL_HEIGHT,
      };
      // Never cut by the frame: all in it, or for a mark outside all out of it.
      const isWhole = isSeen(mark)
        ? box.left >= 2 && box.top >= 2 && box.right <= width - 2 && box.bottom <= height - 2
        : !meets(box, frame);
      if (!isWhole || taken.some((other) => meets(box, other))) return false;
      if (!overMarks && boxes.some((other) => other.mark !== mark && meets(box, other.box))) {
        return false;
      }
      taken.push(box);
      return true;
    });
    if (at === undefined) return false;
    labels.set(mark, { text, ...at });
    return true;
  };
  for (const mark of placed.filter(({ label }) => label !== "").sort(first)) {
    if (tryLabel(mark, mark.label) || tryLabel(mark, mark.shortLabel) || !mark.isOn) continue;
    tryLabel(mark, mark.shortLabel || mark.label, true);
  }
  return placed
    .sort((a, b) => a.y - b.y)
    .map((mark) => {
      const label = labels.get(mark);
      return {
        ...mark,
        label: label?.text ?? "",
        labelAt: label === undefined ? null : { x: label.x, y: label.y },
        isInView: isSeen(mark),
      };
    });
}
