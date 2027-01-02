import {
  isProfileTrader,
  traderOfferGate,
  type PriceGate,
  type Quest,
  type QuestProgress,
} from "@tarkov/data";
import { listed, quoted, upperFirst } from "../text/words.js";
import { requirements, traderName, type QuestBook } from "./book.js";
import { questNames } from "./words.js";

/** What a player's quests are worked out from. `gate` is their profile, or `null` with none. */
export interface QuestInput {
  readonly book: QuestBook;
  readonly progress: QuestProgress;
  readonly gate: PriceGate;
}

/** The same, with the player's lists ready to look in. A quest is in at most one of them. */
export interface QuestPlayer extends QuestInput {
  readonly done: ReadonlySet<string>;
  readonly failed: ReadonlySet<string>;
  readonly active: ReadonlySet<string>;
}

export function questPlayer({ book, progress, gate }: QuestInput): QuestPlayer {
  const done = new Set(progress.done);
  const failed = new Set(progress.failed.filter((slug) => !done.has(slug)));
  const active = new Set(progress.active.filter((slug) => !done.has(slug) && !failed.has(slug)));
  return { book, progress, gate, done, failed, active };
}

/** Something a quest waits for that the player doesn't have yet. */
export interface QuestNeed {
  /** In a sentence after "Needs": "level 20", "2 more of Prapor’s quests". */
  readonly text: string;
  /** On its own line: "Level 20", "Finish 2 more of Prapor’s quests". */
  readonly label: string;
  /** The quest it is about, when it is one. */
  readonly quest: Quest | null;
  /** For a number of quests out of a list: the whole list. */
  readonly from: readonly Quest[];
  /** How many quests it takes, or 1 for anything else. */
  readonly short: number;
  /** Whether only the quests named in `text` can meet it. */
  readonly isExact: boolean;
}

/** Whether only the other side is given the quest. With no side chosen, none are. */
export const isOtherSide = ({ faction }: QuestProgress, quest: Quest): boolean =>
  faction !== null && quest.faction !== null && quest.faction !== faction;

const need = (text: string, quest: Quest | null = null): QuestNeed => ({
  text,
  label: upperFirst(text),
  quest,
  from: [],
  short: 1,
  isExact: true,
});

function loyaltyState({ gate }: QuestPlayer, { trader, level }: Quest["loyalty"][number]) {
  return traderOfferGate({ traderNormalizedName: trader, minLevel: level, quest: null }, gate)
    .state;
}

/** The quest a requirement names, when the player can be asked for it. */
function earlier({ book, progress }: QuestPlayer, slug: string): Quest | null {
  const quest = book.bySlug.get(slug);
  return quest === undefined || isOtherSide(progress, quest) ? null : quest;
}

function questNeed(player: QuestPlayer, after: Quest["after"][number]): QuestNeed | null {
  const { done, active, failed } = player;
  const quest = earlier(player, after.quest);
  if (quest === null) return null;
  const { slug, name } = quest;
  const takes = new Set(after.statuses);
  if (done.has(slug) && (takes.has("complete") || takes.has("active"))) return null;
  if (active.has(slug) && takes.has("active")) return null;
  if (failed.has(slug))
    return takes.has("failed") ? null : need(`${quoted(name)}, which failed`, quest);
  if (takes.has("active")) return need(`${quoted(name)} started`, quest);
  if (!takes.has("complete")) return need(`${quoted(name)} to fail`, quest);
  return need(quoted(name) + (takes.has("failed") ? " done or failed" : ""), quest);
}

/** What is missing of "at least N of these quests done", or `null` when nothing is. */
function poolNeed(player: QuestPlayer, pool: Quest["pools"][number]): QuestNeed | null {
  const { book, done, failed } = player;
  const from = pool.quests.flatMap((slug) => earlier(player, slug) ?? []);
  const short = pool.atLeast - pool.quests.filter((slug) => done.has(slug)).length;
  if (short <= 0) return null;
  const left = from.filter(({ slug }) => !done.has(slug) && !failed.has(slug));
  let text: string;
  if (left.length >= short && left.length <= 3) {
    text = left.length === short ? questNames(left) : `${short} of ${questNames(left, 3, "or")}`;
  } else {
    const [trader, ...others] = new Set(from.map((quest) => quest.trader));
    const whose =
      trader === undefined || others.length > 0 ? "these" : `${traderName(book, trader)}’s`;
    text = `${short} more of ${whose} quests`;
  }
  return {
    text,
    label: `Finish ${text}`,
    quest: null,
    from,
    short,
    isExact: left.length === short,
  };
}

/** The pools of a quest the player is short of. */
export const poolNeeds = (player: QuestPlayer, quest: Quest): readonly QuestNeed[] =>
  quest.pools.flatMap((pool) => poolNeed(player, pool) ?? []);

/** Whether the profile has a trader above level 1, who then must be open to the player. */
const isTraderRaised = (player: QuestPlayer, trader: string): boolean =>
  player.gate !== null && loyaltyState(player, { trader, level: 2 }) === "open";

/** Everything known that keeps a quest from the player. */
export function missing(player: QuestPlayer, quest: Quest): readonly QuestNeed[] {
  const { book, gate } = player;
  return [
    ...(gate !== null && quest.level > gate.level ? [need(`level ${quest.level}`)] : []),
    ...quest.loyalty
      .filter((loyalty) => loyaltyState(player, loyalty) === "level")
      .map(({ trader, level }) => need(`${traderName(book, trader)} LL${level}`)),
    ...requirements(book, quest)
      .filter((after) => quest.after.includes(after) || !isTraderRaised(player, quest.trader))
      .flatMap((after) => questNeed(player, after) ?? []),
    ...poolNeeds(player, quest),
  ];
}

const BOUNDS = {
  ">=": (value: string) => `${value} or higher`,
  "<=": (value: string) => `${value} or lower`,
  "<": (value: string) => `below ${value}`,
  ">": (value: string) => `above ${value}`,
};

/** What a quest may wait for that the page can't check: it might be open. */
export function unsure(player: QuestPlayer, quest: Quest): readonly string[] {
  const { book, progress, done } = player;
  const giver = traderName(book, quest.trader);
  const reasons = [
    ...(quest.prestige === null ? [] : [`Prestige ${quest.prestige}`]),
    ...quest.reputation.map(
      ({ trader, compare, value }) =>
        `${traderName(book, trader)} reputation ${BOUNDS[compare](String(value).replace("-", "−"))}`,
    ),
    ...quest.loyalty
      .filter((loyalty) => loyaltyState(player, loyalty) === "untracked")
      .map(({ trader, level }) => `${traderName(book, trader)} LL${level}`),
  ];
  for (const { quest: slug, statuses } of quest.after) {
    const before = book.bySlug.get(slug);
    if (before === undefined) continue;
    if (isOtherSide(progress, before)) {
      reasons.push(
        `The game data only lists ${quoted(before.name)}, a ${before.faction} quest, before this one. Check whether ${giver} offers it.`,
      );
    } else if (done.has(slug) && statuses.every((status) => status === "active")) {
      reasons.push(
        `${quoted(before.name)} may have to be unfinished. Check whether ${giver} still offers this.`,
      );
    }
  }
  const isKnownOpen =
    isProfileTrader({ normalizedName: quest.trader }) ||
    quest.trader === "fence" ||
    done.has(book.openers.get(quest.trader)?.slug ?? "");
  if (!isKnownOpen) {
    reasons.push(`${giver} has to be open to you`);
  }
  if (quest.hidden === "dialogue") reasons.push(`Talk to ${giver}`);
  if (quest.hidden === "variable") {
    reasons.push(`Something the game doesn’t show. Check whether ${giver} offers it.`);
  }
  return reasons;
}

/** "Needs level 20, “Debut” and 2 more", or "" when nothing is missing. */
export function needsText(needs: readonly QuestNeed[]): string {
  return needs.length === 0
    ? ""
    : `Needs ${listed(
        needs.map(({ text }) => text),
        3,
      )}`;
}
