import type { Quest, QuestProgress, QuestStep } from "@tarkov/data";
import { listed } from "../text/words.js";
import { itemName, mapName, type QuestBook } from "./book.js";

type Counts = Pick<QuestProgress, "progress">;

/** What the quest log keeps a step's count under. */
const stepKey = (step: QuestStep): string => step.ids.at(-1) ?? "";

/** How many of a step are done, never more than it asks for. */
export const stepCount = ({ progress }: Counts, step: QuestStep): number =>
  Math.min(step.count, progress[stepKey(step)] ?? 0);

/** The steps still to do. Optional ones are never among them. */
export const stepsLeft = (progress: Counts, quest: Quest): readonly QuestStep[] =>
  quest.steps.filter((step) => !step.optional && stepCount(progress, step) < step.count);

/** The progress with `count` of a step done. */
export function setStepCount(
  progress: QuestProgress,
  step: QuestStep,
  count: number,
): QuestProgress {
  const { [stepKey(step)]: _, ...others } = progress.progress;
  const kept = Math.max(0, Math.min(step.count, count));
  return { ...progress, progress: kept === 0 ? others : { ...others, [stepKey(step)]: kept } };
}

/** The item a step is about, when only one will do. */
const onlyItem = (step: QuestStep): string | null =>
  step.items.length === 1 ? step.items[0]! : null;

/** Whether the step is to find something and hand it in, so that the item's name says it all. */
const isFindAndGive = (step: QuestStep): boolean =>
  step.kind === "handIn" && (step.ids.length > 1 || step.foundInRaid);

/** The name of what a step has the player find, when its text leaves it out. */
function unnamedItem(book: QuestBook, step: QuestStep): string | null {
  const item = onlyItem(step);
  if (step.kind !== "findItem" || item === null) return null;
  const name = itemName(book, item);
  return step.text.includes(name) ? null : name;
}

/**
 * A step's text without " on Customs", for where the page already says so. A step for several maps
 * keeps them all: " on Customs, Woods, or Reserve" says nothing without its start.
 */
function withoutMap(book: QuestBook, { text, maps }: QuestStep, map: string | null): string {
  if (map === null || maps.length > 1) return text;
  const name = mapName(book, map).replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");
  return text.replace(new RegExp(` (?:on|at|in) (?:the )?${name}(?=$|[,.]| \\()`), "").trim();
}

/** Whether a step's time of day has to be said: some texts have it. */
const isTimed = ({ time, text }: QuestStep): boolean =>
  time !== null && !/\b(?:day|night)[ -]?time\b|\bat night\b/i.test(text);

/** When a step counts on Factory, unless the page is showing another map. */
function timeText(step: QuestStep, map: string | null): string {
  if (!isTimed(step) || (map !== null && map !== "factory")) return "";
  const where = map === null && step.maps.length > 1 ? " on Factory" : "";
  return (step.time === "night" ? ", at night only" : ", by day only") + where;
}

/** A step in one line: "Find 5 Graphics card". `map` is the one the page already names. */
export function stepLine(book: QuestBook, step: QuestStep, map: string | null = null): string {
  const item = onlyItem(step);
  if (isFindAndGive(step) && item !== null) {
    const count = step.count > 1 ? `${step.count} ` : "";
    return `${step.foundInRaid ? "Find" : "Hand in"} ${count}${itemName(book, item)}`;
  }
  const unnamed = unnamedItem(book, step);
  return (
    withoutMap(book, step, map) + (unnamed === null ? "" : ` (${unnamed})`) + timeText(step, map)
  );
}

/** Any one of these: "A", "A or B", "A or 2 others". `others` may be "other keys". */
export const anyOf = (names: readonly string[], others = "others"): string =>
  names.length <= 2 ? names.join(" or ") : `${names[0]} or ${names.length - 1} ${others}`;

/** The keys a step needs, each with the ones that will do instead, or "". */
export const keysText = ({ keys }: QuestStep, nameOf: (id: string) => string): string =>
  listed([...new Set(keys.map((set) => anyOf(set.map(nameOf), "other keys")))], 3);

/** What a step says in the quest's details: the item alone when that is enough. */
export function stepTitle(book: QuestBook, step: QuestStep): string {
  const item = onlyItem(step);
  return isFindAndGive(step) && item !== null ? itemName(book, item) : step.text;
}

/** The small print under a step. */
export function stepNotes(book: QuestBook, step: QuestStep): string {
  const notes: string[] = [];
  if (isFindAndGive(step)) {
    notes.push(
      step.foundInRaid
        ? "Find in raid, then hand in"
        : "Hand in. It doesn’t have to be found in raid",
    );
  }
  if (isTimed(step)) {
    notes.push(step.time === "night" ? "Factory at night only" : "Factory by day only");
  }
  const others = step.items.length - 1;
  if (step.ids.length > 1 && others > 0) {
    notes.push(others === 1 ? "Or 1 other that counts" : `Or ${others} others that count`);
  }
  const unnamed = unnamedItem(book, step);
  if (unnamed !== null) notes.push(unnamed);
  if (step.optional) notes.push("Optional");
  const keys = keysText(step, (id) => itemName(book, id));
  if (keys !== "") notes.push(`Needs ${keys}`);
  return notes.join(". ");
}
