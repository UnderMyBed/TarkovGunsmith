import type { SnapshotSource } from "../snapshot/types.js";

/**
 * Version of `quests.json`. Bump it with any change to {@link QuestData} or to how it is packed: a
 * tab opened before a deploy is then asked to reload instead of misreading the new file.
 */
export const QUEST_DATA_SCHEMA = 1;

export type QuestStatus = "complete" | "active" | "failed";

/** One thing a quest asks for. */
export interface QuestStep {
  /**
   * Upstream's objective ids. A "find X" step and its "hand over X" step are one, in that order.
   */
  readonly ids: readonly string[];
  /** Upstream's objective type, or `handIn` for a hand-over, merged or not. */
  readonly kind: string;
  /** As the game words it. */
  readonly text: string;
  readonly count: number;
  readonly optional: boolean;
  /** Slugs of {@link QuestData.maps}. Empty when none is named. */
  readonly maps: readonly string[];
  /** Set when Factory counts at one time of day only. */
  readonly time: "night" | "day" | null;
  readonly foundInRaid: boolean;
  /** Ids of the items that count, any of them: to find, hand in, place, use, mark with or build. */
  readonly items: readonly string[];
  /** One key of every inner list is needed. */
  readonly keys: readonly (readonly string[])[];
  /** What to wear or shoot with, and an item to picture it by. */
  readonly gear: { readonly label: string; readonly item: string | null } | null;
  /** `unlisted`: it is done in a raid, and upstream doesn't say on which map. */
  readonly where: "map" | "anyRaid" | "noRaid" | "unlisted";
}

export interface QuestItems {
  readonly item: string;
  readonly count: number;
}

export interface QuestRewards {
  readonly experience: number;
  readonly money: readonly { readonly currency: "RUB" | "USD" | "EUR"; readonly amount: number }[];
  readonly standing: readonly { readonly trader: string; readonly value: number }[];
  readonly items: readonly QuestItems[];
  /** Everything else, in words: "Aim drills skill +2". */
  readonly other: readonly string[];
}

/**
 * An offer or a craft a quest opens, on accepting it or on finishing it. `station` is the hideout
 * station's name as shown.
 */
export type QuestUnlock =
  | { readonly item: string; readonly trader: string; readonly level: number }
  | { readonly item: string; readonly station: string; readonly level: number };

/** A quest. Traders and quests are named by slug, upstream's `normalizedName`. */
export interface Quest {
  readonly id: string;
  /** What a profile's `completedQuests` holds. Unique. */
  readonly slug: string;
  /** Unique too: quests that share a name are told apart in brackets. */
  readonly name: string;
  readonly trader: string;
  /** Set when only that side is given the quest. */
  readonly faction: "USEC" | "BEAR" | null;
  /** 0 when upstream names no level. */
  readonly level: number;
  readonly prestige: number | null;
  readonly kappa: boolean;
  /** Empty when upstream links none. */
  readonly wiki: string;
  readonly loyalty: readonly { readonly trader: string; readonly level: number }[];
  readonly reputation: readonly {
    readonly trader: string;
    readonly compare: ">=" | "<=" | "<" | ">";
    readonly value: number;
  }[];
  /** Quests it waits for, each in any one of its statuses. */
  readonly after: readonly {
    readonly quest: string;
    readonly statuses: readonly QuestStatus[];
  }[];
  /** Lists of quests it waits for a number of, any of them, to be complete. */
  readonly pools: readonly { readonly atLeast: number; readonly quests: readonly string[] }[];
  /** Held back by something upstream names without explaining: a game variable, or a dialogue. */
  readonly hidden: "variable" | "dialogue" | null;
  readonly steps: readonly QuestStep[];
  /** Quests whose completion fails this one. */
  readonly failsWith: readonly string[];
  /** What else fails it, after "Fails if you". Empty when there are no words for it. */
  readonly failsIf: string | null;
  readonly rewards: QuestRewards;
  readonly unlocks: readonly QuestUnlock[];
  /** The trader who has no quests for the player until this one is done. */
  readonly opensTrader: string | null;
  /** Handed over when the quest is accepted. */
  readonly given: readonly QuestItems[];
}

/** Every quest, generated at build time and served packed as `/data/quests.json`. */
export interface QuestData {
  readonly schema: number;
  readonly source: SnapshotSource;
  /** The newest `updated` in the items document: in effect, when the documents were read. */
  readonly dataAsOf: string;
  /** The names of every item a quest mentions, by id. */
  readonly items: Readonly<Record<string, { readonly name: string; readonly shortName: string }>>;
  /** The names of every trader a quest mentions, by slug. */
  readonly traders: Readonly<Record<string, string>>;
  readonly maps: readonly { readonly slug: string; readonly name: string }[];
  /** In upstream's order. */
  readonly quests: readonly Quest[];
}
