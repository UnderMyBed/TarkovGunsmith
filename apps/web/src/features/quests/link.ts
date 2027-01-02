import type { Quest } from "@tarkov/data";
import { cutGroups, questGroups, rowLimit, type QuestBoard, type QuestTab } from "./list.js";
import { ALL_MAPS, chosenMap, placeOf, questMaps } from "./maps.js";
import type { QuestState, QuestView } from "./view.js";

/** What a link to the page asks for, by slug. */
export interface QuestLink {
  readonly quest?: string;
  readonly map?: string;
}

/** What the player set on the page. */
export interface QuestChoices {
  readonly tab: QuestTab;
  readonly trader: string | null;
  /** A map's slug, or `ALL_MAPS`; `null` until they pick, for the one with most to do. */
  readonly map: string | null;
}

const TAB_OF: Readonly<Record<QuestState, QuestTab>> = {
  active: "yours",
  open: "canStart",
  maybe: "canStart",
  locked: "locked",
  done: "done",
  failed: "done",
};

/** The list a quest is in, and whether it only shows there with the whole of it. */
export function listWith(
  view: QuestView,
  { trader, map }: Pick<QuestBoard, "trader" | "map">,
  quest: Quest,
): { readonly choices: Pick<QuestChoices, "tab" | "trader">; readonly showsAll: boolean } {
  const choices = {
    tab: TAB_OF[view.states.get(quest.slug) ?? "open"],
    trader: trader === quest.trader ? trader : null,
  };
  const board: QuestBoard = { ...choices, map, query: "", hold: null };
  const first = cutGroups(questGroups(view, board), rowLimit(view, board)).groups;
  return { choices, showsAll: !first.some(({ quests }) => quests.includes(quest)) };
}

/** What the page starts with for a link. What the link names and isn't there is ignored. */
export function openLink(
  view: QuestView,
  link: QuestLink,
  now: QuestChoices,
): {
  readonly choices: QuestChoices;
  /** The slug of the quest to open. */
  readonly chosen: string | null;
  readonly showsAll: boolean;
} {
  const { book, states } = view;
  const maps = questMaps(view);
  const isMap = book.data.maps.some(({ slug }) => slug === link.map);
  const map = maps.find(({ slug }) => slug === link.map)?.slug ?? null;
  const quest = states.has(link.quest ?? "") ? book.bySlug.get(link.quest ?? "") : undefined;
  if (quest === undefined) {
    const choices: QuestChoices = map === null ? now : { tab: "yours", trader: null, map };
    return { choices, chosen: null, showsAll: false };
  }
  const isThere = map !== null && placeOf(view, quest, map) === "here";
  const next = isThere ? map : isMap ? ALL_MAPS : now.map;
  const list = listWith(view, { trader: null, map: chosenMap(maps, next) }, quest);
  return {
    choices: { ...list.choices, map: next },
    chosen: quest.slug,
    showsAll: list.showsAll,
  };
}
