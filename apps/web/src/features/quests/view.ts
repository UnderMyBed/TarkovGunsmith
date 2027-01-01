import type { Quest } from "@tarkov/data";
import {
  isOtherSide,
  missing,
  questPlayer,
  unsure,
  type QuestInput,
  type QuestPlayer,
} from "./needs.js";

/** `maybe`: nothing known is missing, and it may wait for something the page can't check. */
export type QuestState = "active" | "open" | "maybe" | "locked" | "done" | "failed";

/** Everything the page shows, worked out once for a player's quests and profile. */
export interface QuestView extends QuestPlayer {
  /** The quests there are for the player's side, or for both with none chosen. */
  readonly quests: readonly Quest[];
  /** The player's own quests, oldest first. */
  readonly yours: readonly Quest[];
  /** By slug, for each of {@link quests}. */
  readonly states: ReadonlyMap<string, QuestState>;
}

export function questState(player: QuestPlayer, quest: Quest): QuestState {
  const { slug } = quest;
  if (player.done.has(slug)) return "done";
  if (player.failed.has(slug)) return "failed";
  if (player.active.has(slug)) return "active";
  if (missing(player, quest).length > 0) return "locked";
  return unsure(player, quest).length > 0 ? "maybe" : "open";
}

export function questView(input: QuestInput): QuestView {
  const player = questPlayer(input);
  const { book, progress, active } = player;
  const quests = book.data.quests.filter((quest) => !isOtherSide(progress, quest));
  const shown = new Set(quests);
  return {
    ...player,
    quests,
    yours: [...active].flatMap((slug) => {
      const quest = book.bySlug.get(slug);
      return quest !== undefined && shown.has(quest) ? [quest] : [];
    }),
    states: new Map(quests.map((quest) => [quest.slug, questState(player, quest)])),
  };
}
