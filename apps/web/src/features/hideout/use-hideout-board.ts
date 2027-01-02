import { useEffect, useMemo, useState } from "react";
import {
  isHideoutSeen,
  setHideoutSeen,
  useBuilderData,
  type BuilderDataSource,
  type HideoutCraft,
  type HideoutData,
  type HideoutLog,
  type HideoutStation,
} from "@tarkov/data";
import { useMediaQuery } from "../builder/use-narrow-layout.js";
import { isSearch } from "../text/search.js";
import { upgradeKey, type ItemCount, type Upgrade } from "./book.js";
import { findRow, LOOSE_ID, regrouped, rowId, SIDE_ID, type Chosen } from "./choice.js";
import { awayFor, craftGroups, CRAFT_LIMIT, craftStations } from "./craft-groups.js";
import { cutGroups, ROW_LIMIT, searchGroups, upgradeGroups, type Entry } from "./groups.js";
import {
  FIRST_CHOICES,
  openLink,
  type HideoutChoices,
  type HideoutLink,
  type HideoutPart,
} from "./link.js";
import { pinned, pinOf, type Pin } from "./pin.js";
import { itemTiles } from "./tiles.js";
import { levelsLeft, scopeOf, scopeUpgrades, scopeValue } from "./upgrades.js";
import { useHideoutChanges } from "./use-hideout-changes.js";
import { useHideoutView, withItems } from "./use-hideout-view.js";

/** Where details open under what was pressed: what `max-[62.5rem]:` matches. */
const INLINE_DETAILS_QUERY = "not all and (min-width: 62.5rem)";

/** Kept for the visit, which the data source lasts for, so that other pages can be looked at. */
const kept = new WeakMap<BuilderDataSource, HideoutChoices>();

/**
 * The page's state, what it shows for it, and everything a press can change. It starts with what
 * `link` asks for, so mount it again for another one.
 */
export function useHideoutBoard(data: HideoutData, link: HideoutLink) {
  const { view, gate, hasLog, ...rest } = useHideoutView(data);
  const { book } = view;
  const changes = useHideoutChanges(book, gate);
  const inline = useMediaQuery(INLINE_DETAILS_QUERY);

  const visit = useBuilderData();
  const [firstPart] = useState<HideoutPart>(hasLog || isHideoutSeen() ? "upgrades" : "levels");
  // A part picked before the hideout was removed is no longer the one to begin with.
  const [opening] = useState(() =>
    openLink(view, link, {
      ...(kept.get(visit) ?? FIRST_CHOICES),
      ...(firstPart === "levels" && { part: null }),
    }),
  );
  const [choices, setChoices] = useState(opening.choices);
  useEffect(() => void kept.set(visit, choices), [visit, choices]);
  const choose = (change: Partial<HideoutChoices>) => setChoices((now) => ({ ...now, ...change }));
  const [isFirstVisit, setFirstVisit] = useState(firstPart === "levels");
  const [query, setQuery] = useState("");
  const [picked, setChosen] = useState(opening.chosen);
  /** What a link opened, until the player looks for something else. */
  const [linked, setLinked] = useState(opening.chosen);
  const [hold, setHold] = useState<HideoutLog["items"] | null>(null);
  /** Keeps the open row in its place while the level in it is changed. */
  const [pin, setPin] = useState<Pin | null>(null);
  const [showsAll, setShowsAll] = useState(false);

  const part = choices.part ?? firstPart;
  const isSearching = isSearch(query);
  const scope = useMemo(() => scopeOf(view, choices.scope), [view, choices.scope]);
  const upgrades = useMemo(() => scopeUpgrades(view, scope), [view, scope]);
  const stations = useMemo(() => craftStations(view), [view]);
  const station = stations.some(({ slug }) => slug === choices.station) ? choices.station : null;
  const needKey = picked?.kind === "item" ? picked.need : null;
  const tiles = useMemo(() => itemTiles(view, upgrades, needKey), [view, upgrades, needKey]);

  const ordered = useMemo(() => withItems(view, hold), [view, hold]);
  const sorted = useMemo(() => {
    if (part === "levels") return [];
    if (part === "crafts") {
      return craftGroups(ordered, { seconds: choices.away, station, query });
    }
    return isSearching ? searchGroups(ordered, query) : upgradeGroups(ordered, scope);
  }, [part, ordered, choices.away, station, query, isSearching, scope]);
  const all = useMemo(() => {
    const upgrade = picked?.kind === "upgrade" ? book.upgrades.get(picked.key) : undefined;
    return pin === null || upgrade === undefined ? sorted : pinned(sorted, pin, upgrade);
  }, [sorted, pin, picked, book]);
  const chosen = picked && regrouped(all, picked);
  const limit = part === "crafts" && !isSearching ? CRAFT_LIMIT : ROW_LIMIT;
  const linkedRow = linked && findRow(all, linked);
  const hasAll = showsAll || (linkedRow !== null && linkedRow.at >= limit);
  const list = useMemo(() => cutGroups(all, hasAll ? null : limit), [all, hasAll, limit]);
  /** Crafts are ordered by profit, so there is no list of them before prices are in. */
  const isWaiting = part === "crafts" && rest.isSettling;

  const first = list.groups[0];
  const firstRow: Chosen | null =
    inline || isWaiting || first?.entries[0] === undefined
      ? null
      : openedBy(first.id, first.entries[0]);
  const shown = part === "levels" ? null : (chosen ?? firstRow);
  const isLoose =
    part === "upgrades" && !isSearching && chosen?.kind === "upgrade" && !findRow(all, chosen);

  /** Lets the rows go to where they belong. */
  const letGo = () => {
    setHold(null);
    setPin(null);
  };
  /** A change of subject: whatever was open, held or spread out belongs to the last one. */
  const startOver = () => {
    setChosen(null);
    setLinked(null);
    letGo();
    setShowsAll(false);
    changes.close();
  };
  const leaveLevels = () => {
    if (part !== "levels") return;
    setFirstVisit(false);
    setHideoutSeen();
  };

  return {
    ...rest,
    view,
    part,
    scope,
    scopeKey: scopeValue(scope),
    upgrades,
    away: choices.away,
    stations,
    station,
    query,
    isSearching,
    inline,
    isFirstVisit,
    /** Whether there is nothing left to build. */
    isFinished: levelsLeft(view).length === 0,
    tiles,
    list,
    isWaiting,
    /** What the details are about. On a narrow page, only what the player opened. */
    shown,
    /** Whether that is an upgrade with no row in the list. */
    isLoose,
    /** The ids of where a link's upgrade or craft is, once it is drawn. */
    linkedIds:
      linked === null || isWaiting
        ? null
        : linkedRow === null
          ? [LOOSE_ID, SIDE_ID]
          : [rowId(linkedRow.group, linked)],
    change: changes.change,
    closeChange: changes.close,

    pickPart: (next: HideoutPart) => {
      leaveLevels();
      choose({ part: next });
      setQuery("");
      startOver();
    },
    setQuery: (text: string) => {
      leaveLevels();
      if (part === "levels") choose({ part: "upgrades" });
      setQuery(text);
      startOver();
    },
    /** Another scope, which closes what is open unless that is what it was picked from. */
    pickScope: (next: string, from: Upgrade | null = null) => {
      choose({ scope: next });
      startOver();
      if (from !== null) setChosen({ kind: "upgrade", key: from.key });
    },
    pickAway: (seconds: number) => {
      choose({ away: seconds });
      startOver();
    },
    pickStation: (slug: string | null) => {
      choose({ station: slug });
      startOver();
    },
    showAll: () => setShowsAll(true),
    /** The id of the row at a place in the whole list, cut or not. */
    rowAt: (at: number): string | undefined =>
      all.flatMap(({ id, entries }) => entries.map((entry) => rowId(id, entry)))[at],

    /** Shows the details of something on the page. What is open under itself closes again. */
    toggle: (next: Chosen) => {
      letGo();
      setChosen(inline && JSON.stringify(next) === JSON.stringify(chosen) ? null : next);
    },
    close: () => {
      setChosen(null);
      letGo();
    },
    /** Shows an upgrade named in the details, and gives the ids of where it is. */
    openUpgrade: (upgrade: Upgrade): string[] => {
      const next = { kind: "upgrade", key: upgrade.key } as const;
      const row = findRow(upgradeGroups(view, scope), next);
      choose({ part: "upgrades" });
      setQuery("");
      startOver();
      setShowsAll(row !== null && row.at >= ROW_LIMIT);
      setChosen(next);
      return row === null ? [LOOSE_ID, SIDE_ID] : [rowId(row.group, next)];
    },
    openCraft: (craft: HideoutCraft): string[] => {
      const away = awayFor(craft, choices.away);
      const named = { kind: "craft", key: craft.id } as const;
      const groups = craftGroups(view, { seconds: away, station: null, query: "" });
      const { group, at } = findRow(groups, named) ?? { group: "", at: 0 };
      choose({ part: "crafts", away, station: null });
      setQuery("");
      startOver();
      setShowsAll(at >= CRAFT_LIMIT);
      setChosen({ ...named, group });
      return [rowId(group, named)];
    },

    build: (upgrade: Upgrade) => {
      changes.build(upgrade);
      setChosen(null);
      letGo();
    },
    /** From the details, which then show the station's next level, or its last. */
    setLevel: (of: HideoutStation, level: number, from: Upgrade | null) => {
      const { levels } = changes.setLevel(of, level, from);
      setHold(null);
      if (from === null) return;
      if (inline) setPin(pinOf(all, from.key));
      const next = Math.min((levels[of.slug] ?? 0) + 1, of.levels.length);
      setChosen({ kind: "upgrade", key: upgradeKey(of.slug, next) });
    },
    /** Gives the upgrade the change was made from, which shows again. */
    undo: () => {
      changes.undo();
      letGo();
      const from = changes.change?.from ?? null;
      if (from !== null && part === "upgrades") setChosen({ kind: "upgrade", key: from.key });
    },
    setCount: (item: ItemCount, next: (count: number) => number) => {
      setHold(hold ?? view.log.items);
      setChosen(shown);
      changes.setCount(item, next);
    },
    tick: (item: ItemCount) => {
      setHold(hold ?? view.log.items);
      setChosen(shown);
      changes.tick(item);
    },
  };
}

/** What pressing a row opens. */
export function openedBy(group: string, { kind, key }: Entry): Chosen {
  if (kind === "craft") return { kind, key, group };
  return kind === "item" ? { kind, key, need: null } : { kind, key };
}

export type HideoutBoardState = ReturnType<typeof useHideoutBoard>;
