import { useEffect, useMemo, useState } from "react";
import {
  readQuestProgress,
  setQuestProgress,
  useBuilderData,
  usePlayerProfile,
  useQuestProgress,
  type BuilderDataSource,
  type Quest,
  type QuestData,
  type QuestStep,
} from "@tarkov/data";
import { useMediaQuery } from "../builder/use-narrow-layout.js";
import { questBook } from "./book.js";
import {
  addQuests,
  dropQuest,
  failExcluded,
  finishQuest,
  undoChange,
  type QuestChange,
} from "./changes.js";
import { questDetails } from "./details.js";
import {
  cutGroups,
  questGroups,
  questTabs,
  questTraders,
  rowLimit,
  type QuestBoard,
  type QuestTab,
} from "./list.js";
import { chosenMap, holdQuest, questMaps, type QuestHold } from "./maps.js";
import type { QuestInput } from "./needs.js";
import { isSearch } from "../text/search.js";
import { setStepCount, stepCount } from "./steps.js";
import { questView, type QuestState, type QuestView } from "./view.js";

/** Where a quest's details open under its row: what `max-[62.5rem]:` matches. */
const INLINE_DETAILS_QUERY = "not all and (min-width: 62.5rem)";

const TAB_OF: Readonly<Record<QuestState, QuestTab>> = {
  active: "yours",
  open: "canStart",
  maybe: "canStart",
  locked: "locked",
  done: "done",
  failed: "done",
};

/** The list with the player's quests, or with ones to add. With every quest finished, those. */
function firstTab({ yours, done, states }: QuestView): QuestTab {
  if (yours.length > 0) return "yours";
  return [...states.keys()].every((slug) => done.has(slug)) ? "done" : "canStart";
}

/** What the player set on the page. */
interface Choices {
  readonly tab: QuestTab;
  readonly trader: string | null;
  /** A map's slug, or `ALL_MAPS`; `null` until they pick, for the one with most to do. */
  readonly map: string | null;
}

/** Kept for the visit, which the data source lasts for, so that other pages can be looked at. */
const kept = new WeakMap<BuilderDataSource, Choices>();

/** The page's state, what it shows for it, and everything a press can change. */
export function useQuestBoard(data: QuestData) {
  const { gate, hasProfile, profile } = usePlayerProfile();
  const { progress: log, isStored } = useQuestProgress();
  const inline = useMediaQuery(INLINE_DETAILS_QUERY);
  const book = useMemo(() => questBook(data), [data]);
  const progress = useMemo(() => failExcluded(book, log), [book, log]);
  const view = useMemo(() => questView({ book, progress, gate }), [book, progress, gate]);

  const visit = useBuilderData();
  const [choices, setChoices] = useState<Choices>(
    // Not the list: the player may be back from importing their quests.
    () => ({ trader: null, map: null, ...kept.get(visit), tab: firstTab(view) }),
  );
  useEffect(() => void kept.set(visit, choices), [visit, choices]);
  const choose = (change: Partial<Choices>) => setChoices((now) => ({ ...now, ...change }));
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [hold, setHold] = useState<QuestHold | null>(null);
  const [showsAll, setShowsAll] = useState(false);
  const [change, setChange] = useState<{ told: QuestChange; quest: Quest } | null>(null);

  const tabs = useMemo(() => questTabs(view), [view]);
  const traders = useMemo(() => questTraders(view), [view]);
  const maps = useMemo(() => questMaps(view, hold), [view, hold]);
  const map = chosenMap(maps, choices.map);
  const { tab } = choices;
  const trader = traders.some(({ slug }) => slug === choices.trader) ? choices.trader : null;
  const board = useMemo<QuestBoard>(
    () => ({ tab, query, trader, map, hold }),
    [tab, query, trader, map, hold],
  );
  const all = useMemo(() => questGroups(view, board), [view, board]);
  const list = cutGroups(all, showsAll ? null : rowLimit(view, board));

  const picked = chosen !== null && view.states.has(chosen) ? book.bySlug.get(chosen) : undefined;
  const shown = picked ?? (inline ? undefined : list.groups[0]?.quests[0]) ?? null;

  /** A change of subject: whatever was open, held or spread out belongs to the last one. */
  const startOver = () => {
    setChosen(null);
    setHold(null);
    setShowsAll(false);
  };

  /** Keeps the map that shows, which may be there only for having most to do. */
  const stayOnMap = () => map !== null && choose({ map });

  /** Makes a change from what is stored now, and says what it did. The quest stays shown. */
  const tell = (make: (input: QuestInput) => QuestChange, [quest]: readonly Quest[]) => {
    if (quest === undefined) return;
    const told = make({ book, gate, progress: failExcluded(book, readQuestProgress().progress) });
    setQuestProgress(told.progress);
    setHold(null);
    setChosen(quest.slug);
    setChange({ told, quest });
  };

  return {
    view,
    board,
    hasProfile,
    checksQuests: profile.mode === "advanced",
    inline,
    isSearching: isSearch(query),
    /** Whether the page can only say how to start. */
    isFirstVisit: view.yours.length === 0 && firstTab(view) !== "done",
    tabs,
    traders,
    maps,
    map,
    list,
    /** The quest whose details show. On a narrow page, only one the player opened. */
    shown,
    details: shown && questDetails(view, shown, map),
    change,
    /** Whether the browser keeps the player's changes. */
    isStored,
    setQuery: (text: string) => {
      setQuery(text);
      startOver();
    },
    setTrader: (slug: string | null) => {
      choose({ trader: slug });
      startOver();
    },
    pickTab: (next: QuestTab) => {
      choose({ tab: next });
      setQuery("");
      startOver();
    },
    pickMap: (next: string) => {
      choose({ map: next, tab: "yours" });
      startOver();
      // The map being held has no other reason to be on the page.
      if (next === hold?.map) setHold(hold);
    },
    /** The quest at a place in the whole list, cut or not. */
    questAt: (at: number) => all.flatMap(({ quests }) => quests)[at],
    showAll: () => setShowsAll(true),
    /** Shows a quest from the list. Pressing one that is open under its row closes it. */
    toggle: (quest: Quest) => {
      if (hold?.slug !== quest.slug) setHold(null);
      setChosen(inline && chosen === quest.slug ? null : quest.slug);
    },
    /** Shows a quest named somewhere else on the page, in the list it is in. */
    reveal: (quest: Quest) => {
      const next = {
        tab: TAB_OF[view.states.get(quest.slug) ?? "open"],
        trader: trader === quest.trader ? trader : null,
      };
      const asked = { ...board, ...next, query: "", hold: null };
      const first = cutGroups(questGroups(view, asked), rowLimit(view, asked)).groups;
      choose(next);
      setQuery("");
      setHold(null);
      setShowsAll(!first.some(({ quests }) => quests.includes(quest)));
      setChosen(quest.slug);
    },
    add: (...quests: readonly Quest[]) => tell((input) => addQuests(input, quests), quests),
    finish: (quest: Quest) => {
      stayOnMap();
      tell((input) => finishQuest(input, quest), [quest]);
    },
    drop: (quest: Quest) => {
      stayOnMap();
      tell((input) => dropQuest(input, quest), [quest]);
    },
    undo: () => {
      if (change === null) return;
      setQuestProgress(undoChange(readQuestProgress().progress, change.told.undo));
      setHold(null);
      setChange(null);
    },
    closeChange: () => setChange(null),
    /** Ticks a step, or counts it up or down from what is stored now. */
    setCount: (quest: Quest, step: QuestStep, next: (count: number) => number) => {
      const { progress: now } = readQuestProgress();
      stayOnMap();
      setHold(holdQuest(view, quest, map, hold));
      setChosen(quest.slug);
      setChange(null);
      setQuestProgress(setStepCount(now, step, next(stepCount(now, step))));
    },
  };
}

export type QuestBoardState = ReturnType<typeof useQuestBoard>;
