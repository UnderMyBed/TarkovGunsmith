import type { Quest } from "@tarkov/data";
import { isSearch } from "../text/search.js";
import { plural } from "../text/words.js";
import { mapName, traderName, traderRank } from "./book.js";
import { placeOf, type QuestHold, type QuestPlace } from "./maps.js";
import { missing } from "./needs.js";
import { matchQuest } from "./search.js";
import type { QuestState, QuestView } from "./view.js";

export type QuestTab = "yours" | "canStart" | "locked" | "done";

/** What the player has the list show. */
export interface QuestBoard {
  readonly tab: QuestTab;
  /** As typed. While there is one, it searches every quest, whatever the tab. */
  readonly query: string;
  /** A trader's slug, or `null` for all. */
  readonly trader: string | null;
  /** From `chosenMap`: `null` shows all maps. */
  readonly map: string | null;
  readonly hold: QuestHold | null;
}

export interface QuestGroup {
  /** "" for a list that needs no heading. */
  readonly title: string;
  readonly note: string;
  /** How many there are, also once the list is cut; `null` when the title says so. */
  readonly count: number | null;
  readonly quests: readonly Quest[];
}

const TABS: readonly { tab: QuestTab; label: string; states: readonly QuestState[] }[] = [
  { tab: "yours", label: "Your quests", states: ["active"] },
  { tab: "canStart", label: "Could start", states: ["open", "maybe"] },
  { tab: "locked", label: "Locked", states: ["locked"] },
  { tab: "done", label: "Done", states: ["done", "failed"] },
];

/** The lists, with how many quests each has whatever is searched or filtered. */
export function questTabs({ states }: QuestView): readonly {
  readonly tab: QuestTab;
  readonly label: string;
  readonly count: number;
}[] {
  const all = [...states.values()];
  return TABS.map(({ tab, label, states: held }) => ({
    tab,
    label,
    count: all.filter((state) => held.includes(state)).length,
  }));
}

/** The traders there are quests from, in the game's order. */
export function questTraders({ book, quests }: QuestView): readonly {
  readonly slug: string;
  readonly name: string;
}[] {
  return [...new Set(quests.map((quest) => quest.trader))]
    .sort((a, b) => traderRank(a) - traderRank(b))
    .map((slug) => ({ slug, name: traderName(book, slug) }));
}

const PLACES: readonly { place: QuestPlace; title: string; note?: string }[] = [
  { place: "ready", title: "Ready to hand in" },
  { place: "here", title: "" },
  { place: "anyMap", title: "On any map" },
  { place: "noRaid", title: "No raid needed" },
  {
    place: "unlisted",
    title: "Map not listed",
    note: "The game data doesn’t say where these steps are.",
  },
  { place: "otherMaps", title: "On other maps" },
];

const SEARCH_ORDER: Readonly<Record<QuestState, number>> = {
  active: 0,
  open: 1,
  maybe: 2,
  locked: 3,
  done: 4,
  failed: 5,
};

function found(view: QuestView, query: string): Quest[] {
  return view.quests
    .flatMap((quest) => {
      const match = matchQuest(view.book, quest, query);
      if (match === null) return [];
      const rank = SEARCH_ORDER[view.states.get(quest.slug)!] + (match.inName ? 0 : 10);
      return [{ quest, rank }];
    })
    .sort((a, b) => a.rank - b.rank)
    .map(({ quest }) => quest);
}

/** Locked quests with the least missing first, then by level. */
function nearestFirst(view: QuestView, quests: readonly Quest[]): Quest[] {
  return quests
    .map((quest) => ({
      quest,
      short: missing(view, quest).reduce((sum, need) => sum + need.short, 0),
    }))
    .sort((a, b) => a.short - b.short || a.quest.level - b.quest.level)
    .map(({ quest }) => quest);
}

/** The quests to list, in groups. A group with none is left out. */
export function questGroups(view: QuestView, board: QuestBoard): readonly QuestGroup[] {
  const { tab, query, trader, map, hold } = board;
  const from = (quests: readonly Quest[]) =>
    trader === null ? quests : quests.filter((quest) => quest.trader === trader);
  const inState = (state: QuestState) =>
    from(view.quests.filter((quest) => view.states.get(quest.slug) === state));
  const group = (title: string, quests: readonly Quest[], note = ""): QuestGroup => ({
    title,
    note,
    count: quests.length,
    quests,
  });
  const groups = (): QuestGroup[] => {
    if (isSearch(query)) {
      const quests = from(found(view, query));
      const title = `${plural(quests.length, "quest")} matching “${query.trim()}”`;
      return [{ ...group(title, quests), count: null }];
    }
    switch (tab) {
      case "yours": {
        const yours = from(view.yours);
        if (map === null) return [group("", yours)];
        const places = yours.map((quest) => placeOf(view, quest, map, hold));
        return PLACES.map(({ place, title, note }) =>
          group(
            title || `On ${mapName(view.book, map)}`,
            yours.filter((_, i) => places[i] === place),
            note,
          ),
        );
      }
      case "canStart":
        return [
          group("Open to you", inState("open")),
          group(
            "Might be open",
            [...inState("maybe")].sort((a, b) => traderRank(a.trader) - traderRank(b.trader)),
            "These need something this page can’t see. Check with the trader.",
          ),
        ];
      case "locked":
        return [group("", nearestFirst(view, inState("locked")))];
      case "done": {
        const failed = inState("failed");
        return [group(failed.length > 0 ? "Done" : "", inState("done")), group("Failed", failed)];
      }
    }
  };
  return groups().filter(({ quests }) => quests.length > 0);
}

/** How many rows to show before the player asks for all. */
export const rowLimit = (view: QuestView, { tab, query }: QuestBoard): number =>
  view.yours.length === 0 && tab === "canStart" && !isSearch(query) ? 10 : 40;

/** The first `limit` quests of the groups, or all of them for `null`. */
export function cutGroups(
  groups: readonly QuestGroup[],
  limit: number | null,
): { readonly groups: readonly QuestGroup[]; readonly total: number; readonly isCut: boolean } {
  const total = groups.reduce((sum, { quests }) => sum + quests.length, 0);
  let room = limit ?? total;
  const shown = groups.map((group) => {
    const quests = group.quests.slice(0, room);
    room -= quests.length;
    return { ...group, quests };
  });
  return {
    groups: shown.filter(({ quests }) => quests.length > 0),
    total,
    isCut: limit !== null && total > limit,
  };
}

/** What to say in place of an empty list. */
export function emptyText({ book }: QuestView, { tab, query, trader }: QuestBoard): string {
  if (isSearch(query)) {
    return "No quests match. Try a quest name, a trader, or an item like Graphics card.";
  }
  if (trader !== null) return `Nothing here from ${traderName(book, trader)}.`;
  return tab === "yours"
    ? "No quests yet. Search for one you have in game and add it."
    : "Nothing here.";
}
