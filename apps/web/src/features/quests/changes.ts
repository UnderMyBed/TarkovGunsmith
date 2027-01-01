import { traderOfferGate, type Quest, type QuestProgress } from "@tarkov/data";
import { shortItemName, traderName } from "./book.js";
import { isOtherSide, poolNeeds, questPlayer, type QuestInput } from "./needs.js";
import { questState } from "./view.js";
import { listed, plural, questNames, quoted } from "./words.js";

type Lists = Pick<QuestProgress, "active" | "failed" | "done">;

/** What {@link undoChange} needs to take a change back. */
export interface QuestUndo {
  readonly before: Lists;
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

/** The quests that had to be finished to get `quests` and aren't marked so, nearest first. */
function earlierQuests({ book, progress }: QuestInput, quests: readonly Quest[]): Quest[] {
  const seen = new Set([...progress.done, ...quests.map((quest) => quest.slug)]);
  const found: Quest[] = [];
  const queue = [...quests];
  for (let quest = queue.shift(); quest !== undefined; quest = queue.shift()) {
    for (const { quest: slug, statuses } of quest.after) {
      const before = book.bySlug.get(slug);
      if (before === undefined || seen.has(slug) || isOtherSide(progress, before)) continue;
      if (!statuses.every((status) => status === "complete")) continue;
      seen.add(slug);
      found.push(before);
      queue.push(before);
    }
  }
  return found;
}

const places = ({ active, failed, done }: Lists) =>
  new Map([
    ...active.map((slug) => [slug, "active"] as const),
    ...failed.map((slug) => [slug, "failed"] as const),
    ...done.map((slug) => [slug, "done"] as const),
  ]);

function movedBetween(before: Lists, after: Lists): Set<string> {
  const [was, is] = [places(before), places(after)];
  return new Set([...was.keys(), ...is.keys()].filter((slug) => was.get(slug) !== is.get(slug)));
}

/**
 * Puts `quests` on the player's list, or among the finished ones. The quests they had to finish
 * first are finished with them, and whatever those exclude fails.
 */
function move(input: QuestInput, quests: readonly Quest[], to: "active" | "done") {
  const { book, progress } = input;
  const earlier = earlierQuests(input, quests);
  const finished = to === "done" ? [...earlier, ...quests] : earlier;
  const kept = new Set([...earlier, ...quests].map((quest) => quest.slug));
  const failed = new Set(progress.failed);
  const failing = [
    ...new Set(finished.flatMap((quest) => book.failing.get(quest.slug) ?? [])),
  ].filter(({ slug }) => !kept.has(slug) && !failed.has(slug));
  const gone = new Set(failing.map((quest) => quest.slug));

  const slugs = quests.map((quest) => quest.slug);
  const staysOn = (slug: string) => !gone.has(slug) && !kept.has(slug);
  const done = progress.done.filter(staysOn);
  const active =
    to === "done"
      ? progress.active.filter(staysOn)
      : [...new Set([...progress.active, ...slugs])].filter(
          (slug) => staysOn(slug) || slugs.includes(slug),
        );
  const next: QuestProgress = {
    ...progress,
    active,
    failed: [...progress.failed.filter((slug) => !kept.has(slug)), ...gone],
    done: [...done, ...finished.map((quest) => quest.slug)],
  };
  return {
    next,
    earlier,
    failing: failing.filter((quest) => !isOtherSide(progress, quest)),
    undo: { before: progress, moved: movedBetween(progress, next) },
  };
}

/** That some finished quests are not marked, because the game only asks for a number of them. */
function unnamedText(
  input: QuestInput,
  quests: readonly Quest[],
  earlier: readonly Quest[],
): string {
  const player = questPlayer(input);
  const [need, ...others] = quests.flatMap((quest) => poolNeeds(player, quest));
  if (need !== undefined && others.length === 0) {
    return ` You also had to finish ${need.text} first. This page can’t tell which you did, so none are marked.`;
  }
  return need !== undefined || earlier.some((quest) => poolNeeds(player, quest).length > 0)
    ? " This page can’t tell every quest you did before, so mark the ones it missed."
    : "";
}

const failsText = (failing: readonly Quest[]): string =>
  failing.length === 0 ? "" : ` That fails ${questNames(failing, 3)}.`;

export function addQuests(input: QuestInput, quests: readonly Quest[]): QuestChange {
  const { next, earlier, failing, undo } = move(input, quests, "active");
  const them = earlier.length === 1 ? "it" : "them";
  const these = quests.length === 1 ? "this one" : "these";
  const marked =
    earlier.length === 0
      ? ""
      : ` Marked ${plural(earlier.length, "earlier quest")} done, because you had to finish ${them} to get ${these}.`;
  return {
    progress: next,
    text:
      `Added ${questNames(quests, 3)}.` +
      marked +
      failsText(failing) +
      unnamedText({ ...input, progress: next }, quests, earlier),
    opened: [],
    undo,
  };
}

/** What the quest's traders sell for it: first what the player can buy now. */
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
    if (traderOfferGate(offer, gate).state === "open") {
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
  const waiting = [quest, ...failing].flatMap(({ slug }) => book.waiting.get(slug) ?? []);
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
      (earlier.length === 0 ? "" : ` ${plural(earlier.length, "earlier quest")} marked done too.`) +
      failsText(failing) +
      salesText(input, quest) +
      (before.active.has(quest.slug) ? "" : unnamedText(after, [quest], earlier)),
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
  const restored = (key: keyof Lists): string[] => {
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
