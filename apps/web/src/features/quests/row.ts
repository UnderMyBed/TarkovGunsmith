import type { Quest, QuestStep } from "@tarkov/data";
import { isSearch } from "../text/search.js";
import { plural } from "../text/words.js";
import { shortMapName, traderName } from "./book.js";
import type { QuestBoard } from "./list.js";
import { placeOf } from "./maps.js";
import { missing, needsText } from "./needs.js";
import { matchQuest } from "./search.js";
import { stepCount, stepLine, stepsLeft } from "./steps.js";
import type { QuestState, QuestView } from "./view.js";

/** The id of a quest's row on the page. */
export const questRowId = (quest: Pick<Quest, "slug">): string => `quest-${quest.slug}`;

/** What a quest's row says. */
export interface QuestRow {
  readonly name: string;
  readonly traderName: string;
  /** The next step, or what a locked quest needs. */
  readonly line: string;
  /** Whether `line` says what is missing. */
  readonly isLocked: boolean;
  /** "Woods, Customs", "3 maps", or "" when the page already says where. */
  readonly maps: string;
  /** "2 of 5" steps, or where the quest stands in a search. */
  readonly side: string;
  readonly isReady: boolean;
  /** "USEC only" while the player has chosen no side. */
  readonly only: string;
  readonly canAdd: boolean;
  readonly addLabel: string;
}

const STATE_TEXT: Readonly<Record<QuestState, string>> = {
  active: "Yours",
  done: "Done",
  failed: "Failed",
  locked: "Locked",
  maybe: "Might be open",
  open: "Open to you",
};

/** "USEC only", or "" for a quest of both sides or once the player has chosen theirs. */
export const onlyText = ({ progress }: QuestView, { faction }: Quest): string =>
  faction === null || progress.faction !== null ? "" : `${faction} only`;

const mapsOf = (steps: readonly QuestStep[]): string[] => [
  ...new Set(steps.flatMap((step) => step.maps)),
];

/** The step of the player's own quest to do next, seen from `map`, and what else is left. */
function nextLine(view: QuestView, quest: Quest, map: string | null, told: string | null): string {
  const { book, progress } = view;
  const left = stepsLeft(progress, quest);
  const here = map === null ? [] : left.filter((step) => step.maps.includes(map));
  const next =
    here[0] ??
    left.find((step) => step.maps.length > 0) ??
    left.find((step) => step.where === "anyRaid") ??
    left[0];
  if (next === undefined) return "Ready to hand in";
  const count = stepCount(progress, next);
  const more = (here.length || left.length) - 1;
  return (
    stepLine(book, next, here.length > 0 ? map : told) +
    (count > 0 ? ` (${count} of ${next.count})` : "") +
    (more > 0 ? `, and ${more} more${here.length > 0 ? " here" : ""}` : "")
  );
}

export function questRow(view: QuestView, quest: Quest, board: QuestBoard): QuestRow {
  const { book, progress } = view;
  const state = view.states.get(quest.slug) ?? "open";
  const searching = isSearch(board.query);
  const map = board.tab === "yours" && !searching ? board.map : null;
  const isYours = state === "active";
  const left = stepsLeft(progress, quest);

  const isMapTold = isYours
    ? map !== null && placeOf(view, quest, map, board.hold) !== "otherMaps"
    : searching;
  const maps = isMapTold ? [] : mapsOf(isYours ? left : quest.steps);
  const told = maps.length === 1 ? maps[0]! : null;

  const match = searching ? matchQuest(book, quest, board.query) : null;
  const isLocked = state === "locked" && !match?.step;
  let line: string;
  if (match?.step) line = stepLine(book, match.step, told);
  else if (isYours) line = nextLine(view, quest, map, told);
  else if (isLocked) line = needsText(missing(view, quest));
  else {
    const [first, ...others] = quest.steps;
    line = first === undefined ? "" : stepLine(book, first, told);
    if (others.length > 0) line += `, and ${others.length} more`;
  }

  const asked = quest.steps.filter((step) => !step.optional).length;
  let side = "";
  if (searching) side = STATE_TEXT[state];
  else if (isYours && asked > 0) side = `${asked - left.length} of ${asked}`;

  return {
    name: quest.name,
    traderName: traderName(book, quest.trader),
    line,
    isLocked,
    maps:
      maps.length > 2
        ? plural(maps.length, "map")
        : maps.map((slug) => shortMapName(book, slug)).join(", "),
    side,
    isReady: isYours && left.length === 0,
    only: onlyText(view, quest),
    canAdd: !isYours && state !== "done",
    addLabel: `Add ${quest.name} to your quests`,
  };
}
