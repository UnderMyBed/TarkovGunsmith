import { traderOfferGate, type Quest, type QuestProgress } from "@tarkov/data";
import { listed, plural, quoted } from "../text/words.js";
import { shortItemName, traderName, type QuestBook } from "./book.js";
import { earlierQuests, places, type Earlier, type QuestLists } from "./earlier.js";
import { isOtherSide, poolNeeds, questPlayer, type QuestInput } from "./needs.js";
import { questState } from "./view.js";
import { questNames } from "./words.js";

/** What {@link undoChange} needs to take a change back. */
export interface QuestUndo {
  readonly before: QuestLists;
  /** The quests the change moved. */
  readonly moved: ReadonlySet<string>;
}

/** A change to the player's quests: what to store, and what to tell them. */
export interface QuestChange {
  readonly progress: QuestProgress;
  readonly text: string;
  /** Quests it opened, which the player can add in one go. */
  readonly opened: readonly Quest[];
  readonly undo: QuestUndo;
}

function movedBetween(before: QuestLists, after: QuestLists): Set<string> {
  const [was, is] = [places(before), places(after)];
  return new Set([...was.keys(), ...is.keys()].filter((slug) => was.get(slug) !== is.get(slug)));
}

/** The finished quests that would have failed one of these. */
const doneRivals = (quests: readonly Quest[], done: ReadonlySet<string>): string[] => [
  ...new Set(quests.flatMap(({ failsWith }) => failsWith.filter((slug) => done.has(slug)))),
];

/**
 * The player's quests with the active ones failed that a finished one excludes, as when it was
 * marked done on the profile page, which doesn't know.
 */
export function failExcluded({ bySlug }: QuestBook, progress: QuestProgress): QuestProgress {
  const done = new Set(progress.done);
  const out = new Set(
    progress.active.filter((slug) => {
      const quest = bySlug.get(slug);
      return quest !== undefined && !done.has(slug) && doneRivals([quest], done).length > 0;
    }),
  );
  if (out.size === 0) return progress;
  return {
    ...progress,
    active: progress.active.filter((slug) => !out.has(slug)),
    failed: [...progress.failed.filter((slug) => !out.has(slug)), ...out],
  };
}

/**
 * Puts `quests` on the player's list, or among the finished ones. The quests before them go where
 * they must have gone, and one that would have failed an active one isn't done. Whatever a newly finished quest excludes fails, but for a finished one that
 * doesn't exclude it in turn: that can have come first.
 */
function move(input: QuestInput, quests: readonly Quest[], to: "active" | "done") {
  const { book, progress } = input;
  const earlier = earlierQuests(input, quests);
  const was = places(progress);
  const ruledOut =
    to === "done"
      ? []
      : doneRivals(quests, new Set(progress.done)).flatMap((slug) => book.bySlug.get(slug) ?? []);
  const finished = to === "done" ? [...earlier.done, ...quests] : earlier.done;
  const moving = new Set(
    [...earlier.done, ...earlier.failed, ...quests, ...ruledOut].map(({ slug }) => slug),
  );
  const failing = new Set(
    finished.flatMap(({ slug, failsWith }) =>
      (book.failing.get(slug) ?? []).filter(
        (rival) =>
          !moving.has(rival.slug) &&
          was.get(rival.slug) !== "failed" &&
          (was.get(rival.slug) !== "done" || failsWith.includes(rival.slug)),
      ),
    ),
  );
  const slugs = (list: Iterable<Quest>) => [...list].map((quest) => quest.slug);
  const gone = new Set(slugs(failing));
  const staying = (list: readonly string[]) =>
    list.filter((slug) => !gone.has(slug) && !moving.has(slug));
  const added = new Set(slugs(quests));
  const next: QuestProgress = {
    ...progress,
    active:
      to === "done"
        ? staying(progress.active)
        : [...new Set([...progress.active, ...added])].filter(
            (slug) => added.has(slug) || (!gone.has(slug) && !moving.has(slug)),
          ),
    failed: [...staying(progress.failed), ...slugs(earlier.failed), ...gone],
    done: [...staying(progress.done), ...slugs(finished)],
  };
  return {
    next,
    earlier,
    ruledOut,
    failing: [...failing].filter((quest) => !isOtherSide(progress, quest)),
    undo: { before: progress, moved: movedBetween(progress, next) },
  };
}

/** The quests before these that the player has to mark themselves, and why. */
function unmarkedText(input: QuestInput, quests: readonly Quest[], earlier: Earlier): string {
  const player = questPlayer(input);
  const sides = new Set(earlier.sided.map((quest) => quest.faction));
  let text = [...sides]
    .map((side) => {
      const names = questNames(
        earlier.sided.filter((quest) => quest.faction === side),
        3,
      );
      return ` If you’re ${side}, you also had to finish ${names} first.`;
    })
    .join("");
  const [need, ...others] = quests.flatMap((quest) => poolNeeds(player, quest));
  if (need !== undefined) {
    const [isnt, it] = need.short === 1 ? ["It isn’t", "it"] : ["They aren’t", "them"];
    text +=
      ` You also had to finish ${need.text} first. ` +
      (need.isExact
        ? `${isnt} marked, so mark ${it} if you did.`
        : "This page can’t tell which you did, so none are marked.");
  }
  const isPartial =
    others.length > 0 ||
    earlier.isPartial ||
    earlier.done.some((quest) => poolNeeds(player, quest).length > 0);
  return isPartial
    ? `${text} This page can’t tell every quest you did before, so mark the ones it missed.`
    : text;
}

const hadToFailText = ({ failed }: Earlier): string =>
  failed.length === 0
    ? ""
    : ` Marked ${questNames(failed, 3)} failed, because that had to happen first.`;

const failsText = (failing: readonly Quest[]): string =>
  failing.length === 0 ? "" : ` That fails ${questNames(failing, 3)}.`;

export function addQuests(input: QuestInput, quests: readonly Quest[]): QuestChange {
  const { next, earlier, ruledOut, failing, undo } = move(input, quests, "active");
  const them = earlier.done.length === 1 ? "it" : "them";
  const these = quests.length === 1 ? "this one" : "these";
  const { done, failed } = input.progress;
  const isBack = quests.every(({ slug }) => done.includes(slug) || failed.includes(slug));
  const marked =
    earlier.done.length === 0
      ? ""
      : ` Marked ${plural(earlier.done.length, "earlier quest")} done, because you had to finish ${them} to get ${these}.`;
  return {
    progress: next,
    text:
      (isBack
        ? `Put ${questNames(quests, 3)} back in your quests.`
        : `Added ${questNames(quests, 3)}.`) +
      marked +
      (ruledOut.length === 0
        ? ""
        : ` Took ${questNames(ruledOut, 3)} off your finished quests, because finishing ${ruledOut.length === 1 ? "it" : "them"} fails ${these}.`) +
      hadToFailText(earlier) +
      failsText(failing) +
      (isBack ? "" : unmarkedText({ ...input, progress: next }, quests, earlier)),
    opened: [],
    undo,
  };
}

/** What the quest's traders sell for it: first what their profile lets them buy now. */
function salesText({ book, gate }: QuestInput, quest: Quest): string {
  const offers = new Map<string, { trader: string; level: number; items: string[] }>();
  for (const unlock of quest.unlocks) {
    if (!("trader" in unlock)) continue;
    const { trader, level, item } = unlock;
    const key = `${trader} ${level}`;
    const offer = offers.get(key) ?? { trader, level, items: [] };
    offer.items.push(shortItemName(book, item));
    offers.set(key, offer);
  }
  const [now, later]: [string[], string[]] = [[], []];
  for (const { trader, level, items } of offers.values()) {
    const what = listed([...new Set(items)], 2);
    const offer = { traderNormalizedName: trader, minLevel: level, quest: null };
    if (gate !== null && traderOfferGate(offer, gate).state === "open") {
      now.push(` ${traderName(book, trader)} now sells ${what}.`);
    } else {
      later.push(` ${traderName(book, trader)} sells ${what} at LL${level}.`);
    }
  }
  return [...now, ...later].join("");
}

export function finishQuest(input: QuestInput, quest: Quest): QuestChange {
  const { book, progress } = input;
  const { next, earlier, failing, undo } = move(input, [quest], "done");
  const [before, after] = [questPlayer(input), questPlayer({ ...input, progress: next })];
  const waiting = [quest, ...earlier.failed, ...failing].flatMap(
    ({ slug }) => book.waiting.get(slug) ?? [],
  );
  const opened = [...new Set(waiting)].filter(
    (other) =>
      !isOtherSide(progress, other) &&
      questState(after, other) === "open" &&
      questState(before, other) !== "open",
  );
  return {
    progress: next,
    text:
      `${quoted(quest.name)} is done.` +
      (opened.length === 0 ? "" : ` It opened ${questNames(opened, 3)}.`) +
      (earlier.done.length === 0
        ? ""
        : ` ${plural(earlier.done.length, "earlier quest")} marked done too.`) +
      hadToFailText(earlier) +
      failsText(failing) +
      salesText(input, quest) +
      (before.active.has(quest.slug) ? "" : unmarkedText(after, [quest], earlier)),
    opened,
    undo,
  };
}

export function dropQuest({ progress }: QuestInput, quest: Quest): QuestChange {
  const others = (list: readonly string[]) => list.filter((slug) => slug !== quest.slug);
  const { active, failed, done } = progress;
  const next = { ...progress, active: others(active), failed: others(failed), done: others(done) };
  return {
    progress: next,
    text: `Took ${quoted(quest.name)} off your list.`,
    opened: [],
    undo: { before: progress, moved: movedBetween(progress, next) },
  };
}

/**
 * Takes a change back: every quest it moved returns to where it was. What was changed since stays,
 * here or in another tab, and so do all step counts.
 */
export function undoChange(current: QuestProgress, { before, moved }: QuestUndo): QuestProgress {
  const restored = (key: keyof QuestLists): string[] => {
    const is = new Set(current[key]);
    const was = new Set(before[key]);
    return [
      ...before[key].filter((slug) => moved.has(slug) || is.has(slug)),
      ...current[key].filter((slug) => !moved.has(slug) && !was.has(slug)),
    ];
  };
  return {
    ...current,
    active: restored("active"),
    failed: restored("failed"),
    done: restored("done"),
  };
}
