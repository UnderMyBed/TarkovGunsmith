import type { Quest, QuestStep } from "@tarkov/data";
import { itemName, traderName, type QuestBook } from "./book.js";
import { isOtherSide, missing, unsure } from "./needs.js";
import { onlyText } from "./row.js";
import { stepCount, stepNotes, stepsLeft, stepTitle } from "./steps.js";
import type { QuestState, QuestView } from "./view.js";
import { questNames } from "./words.js";

/** What a button does: `addQuests`, `finishQuest` or `dropQuest`. */
export type QuestAct = "add" | "finish" | "drop";

export interface DetailNeed {
  readonly text: string;
  /** `false` for something the page can't check. */
  readonly isMissing: boolean;
  /** The quest it is about, to go to. */
  readonly quest: Quest | null;
  /** The quests a number is asked of. */
  readonly from: readonly { readonly quest: Quest; readonly isDone: boolean }[];
}

export interface DetailStep {
  /** To pass to `setStepCount`. */
  readonly step: QuestStep;
  readonly title: string;
  readonly notes: string;
  readonly item: string | null;
  /** A step is ticked, counted, or only read on a quest that isn't the player's. */
  readonly control: "box" | "counter" | "none";
  readonly count: number;
  /** "2/5" beside a counter, "×5" when only read, or "". */
  readonly countText: string;
  readonly isDone: boolean;
  /** Not on the map the player has chosen. */
  readonly isElsewhere: boolean;
  /** A gun to build, which the site can help with. */
  readonly isBuild: boolean;
}

export interface DetailItem {
  readonly item: string;
  readonly name: string;
  /** "×3", or how to get it: "Skier LL3". */
  readonly text: string;
}

export interface QuestDetails {
  readonly state: QuestState;
  /** "Skier, done, needed for Kappa". */
  readonly about: string;
  readonly main: { readonly label: string; readonly act: QuestAct; readonly isPrimary: boolean };
  readonly other: { readonly label: string; readonly act: QuestAct } | null;
  /** What keeps it from the player, or might. Empty for a quest they have, had or can take. */
  readonly needs: readonly DetailNeed[];
  readonly steps: readonly DetailStep[];
  /** A sentence on what fails it, or "". */
  readonly fails: string;
  readonly given: readonly DetailItem[];
  /** Rewards other than items, or "". */
  readonly rewards: string;
  readonly rewardItems: readonly DetailItem[];
  readonly unlocks: readonly DetailItem[];
  readonly leadsTo: readonly Quest[];
  readonly wiki: string;
}

const number = (value: number) => value.toLocaleString("en-US");
const CURRENCY = { RUB: "₽", USD: "$", EUR: "€" } as const;

function buttons(state: QuestState, isReady: boolean): Pick<QuestDetails, "main" | "other"> {
  if (state === "active") {
    return {
      main: { label: "Mark done", act: "finish", isPrimary: isReady },
      other: { label: "Remove", act: "drop" },
    };
  }
  const isBack = state === "done" || state === "failed";
  return {
    main: {
      label: isBack ? "Put back in your quests" : "Add to your quests",
      act: "add",
      isPrimary: true,
    },
    other: state === "done" ? null : { label: "Already done", act: "finish" },
  };
}

function needsOf(view: QuestView, quest: Quest): DetailNeed[] {
  return [
    ...missing(view, quest).map(({ label, quest: earlier, from }) => ({
      text: label,
      isMissing: true,
      quest: earlier,
      from: from.map((one) => ({ quest: one, isDone: view.done.has(one.slug) })),
    })),
    ...unsure(view, quest).map((text) => ({ text, isMissing: false, quest: null, from: [] })),
  ];
}

function stepOf(
  view: QuestView,
  step: QuestStep,
  isYours: boolean,
  map: string | null,
): DetailStep {
  const count = stepCount(view.progress, step);
  const isCounted = step.count > 1;
  let countText = "";
  if (isCounted)
    countText = isYours ? `${number(count)}/${number(step.count)}` : `×${number(step.count)}`;
  return {
    step,
    title: stepTitle(view.book, step),
    notes: stepNotes(view.book, step),
    item: step.items[0] ?? null,
    control: !isYours ? "none" : isCounted ? "counter" : "box",
    count,
    countText,
    isDone: count >= step.count,
    isElsewhere: isYours && map !== null && step.maps.length > 0 && !step.maps.includes(map),
    isBuild: step.kind === "buildWeapon",
  };
}

function failsText({ book, progress }: QuestView, { failsWith, failsIf }: Quest): string {
  const rivals = failsWith.flatMap((slug) => book.bySlug.get(slug) ?? []);
  const named = rivals.filter((quest) => !isOtherSide(progress, quest));
  const sentences =
    named.length === 0 ? [] : [`Fails if you finish ${questNames(named, 4, "or")}.`];
  if (failsIf === "") sentences.push("This quest can fail. Check the wiki.");
  else if (failsIf !== null) sentences.push(`Fails if you ${failsIf}.`);
  return sentences.join(" ");
}

function rewardsText(book: QuestBook, { experience, money, standing, other }: Quest["rewards"]) {
  return [
    ...(experience > 0 ? [`${number(experience)} XP`] : []),
    ...standing.map(
      ({ trader, value }) =>
        `${traderName(book, trader)} reputation ${value < 0 ? "−" : "+"}${Math.abs(value)}`,
    ),
    ...money.map(({ currency, amount }) => `${CURRENCY[currency]}${number(amount)}`),
    ...other,
  ].join(", ");
}

/** Everything the page says about one quest. `map` is the chosen one, or `null` for all. */
export function questDetails(view: QuestView, quest: Quest, map: string | null): QuestDetails {
  const { book, progress } = view;
  const state = view.states.get(quest.slug) ?? "open";
  const isYours = state === "active";
  const items = (list: Quest["given"]): DetailItem[] =>
    list.map(({ item, count }) => ({
      item,
      name: itemName(book, item),
      text: count > 1 ? `×${number(count)}` : "",
    }));
  return {
    state,
    about: [
      traderName(book, quest.trader),
      state === "done" || state === "failed" ? state : "",
      onlyText(view, quest),
      quest.kappa ? "needed for Kappa" : "",
    ]
      .filter(Boolean)
      .join(", "),
    ...buttons(state, isYours && stepsLeft(progress, quest).length === 0),
    needs: state === "locked" || state === "maybe" ? needsOf(view, quest) : [],
    steps: quest.steps.map((step) => stepOf(view, step, isYours, map)),
    fails: failsText(view, quest),
    given: items(quest.given),
    rewards: rewardsText(book, quest.rewards),
    rewardItems: items(quest.rewards.items),
    unlocks: quest.unlocks.map((unlock) => ({
      item: unlock.item,
      name: itemName(book, unlock.item),
      text:
        "trader" in unlock
          ? `${traderName(book, unlock.trader)} LL${unlock.level}`
          : `${unlock.station} level ${unlock.level}`,
    })),
    leadsTo: (book.leadsTo.get(quest.slug) ?? []).filter((next) => !isOtherSide(progress, next)),
    wiki: quest.wiki,
  };
}
