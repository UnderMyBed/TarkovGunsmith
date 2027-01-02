import type { MapDrawing } from "@tarkov/data";
import type { QuestBook } from "../quests/book.js";
import { itemName } from "../quests/book.js";
import { keysText, stepLine } from "../quests/steps.js";
import { quoted } from "../text/words.js";
import { numbersText, type MapStep } from "./places.js";

/** "2nd floor", or "" for the ground. */
export const floorText = (drawing: MapDrawing | null, floor: number): string =>
  floor === 0 ? "" : (drawing?.floors[floor]?.name ?? "").replace("Floor", "floor");

/** What a step says, and the small print under it. */
export interface StepText {
  readonly title: string;
  /** Its places' numbers, a tick once done, or "" with no place to go. */
  readonly badge: string;
  /** Set when any one of its places will do. */
  readonly choice: string;
  readonly notes: string;
}

/** A key the game itself has no name for reads as a name only in quotes. */
const keyName = (book: QuestBook) => (id: string) => {
  const name = itemName(book, id);
  return /^unknown/i.test(name) ? quoted(name) : name;
};

export function stepText(
  book: QuestBook,
  map: string,
  drawing: MapDrawing | null,
  { step, places, count, isDone }: MapStep,
  /** What to say of its floor, where that isn't only the one of its place. */
  onFloor?: string,
): StepText {
  const keys = keysText(step, keyName(book));
  const [place, ...others] = places;
  // A kill is made from anywhere that sees the place.
  const ownFloor =
    place !== undefined && others.length === 0 && step.kind !== "shoot"
      ? floorText(drawing, place.floor)
      : "";
  const floor = onFloor ?? ownFloor;
  return {
    title: stepLine(book, step, map),
    badge: isDone ? "✓" : numbersText(places.map(({ number }) => number)),
    choice:
      others.length > 0 && step.count === 1 && !step.optional && !/\ball\b/i.test(step.text)
        ? "Any one of these"
        : "",
    notes: [
      ...(keys === "" ? [] : [`Needs ${keys}`]),
      ...(floor === "" ? [] : [floor]),
      ...(step.optional ? ["Optional"] : []),
      ...(step.count > 1 ? [`${count} of ${step.count.toLocaleString("en-US")}`] : []),
    ].join(". "),
  };
}
