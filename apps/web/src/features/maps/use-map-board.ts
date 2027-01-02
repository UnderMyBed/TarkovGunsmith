import { useCallback, useEffect, useMemo, useState } from "react";
import {
  readQuestProgress,
  setQuestProgress,
  usePlayerProfile,
  useQuestProgress,
  type GameMode,
  type MapData,
  type MapSpot,
  type QuestData,
} from "@tarkov/data";
import { useMediaQuery } from "../builder/use-narrow-layout.js";
import { questBook, shortName } from "../quests/book.js";
import { failExcluded } from "../quests/changes.js";
import { questMaps } from "../quests/maps.js";
import { takeTiles } from "../quests/raid.js";
import { setStepCount, stepCount } from "../quests/steps.js";
import { questView } from "../quests/view.js";
import { bossCardText, bossRows, markedPlaces } from "./bosses.js";
import { drawnFloors, exitRows, transitRows } from "./exits.js";
import { keepChoices, readChoices, type KeptChoices, type Layer, type Side } from "./kept.js";
import type { MapThings } from "./marks.js";
import { chipOrder, firstMap, mapChoices } from "./picker.js";
import {
  hasStepOn,
  mapPlan,
  planSteps,
  questsByKey,
  syncHolds,
  type MapHolds,
  type MapStep,
} from "./places.js";
import { cardContent, isSelected, selectionSpots, type Selection } from "./selection.js";
import { floorText, stepText } from "./step-text.js";
import { useMapCamera } from "./use-map-camera.js";

/** What `max-[43.8125rem]:` matches. */
const PHONE_QUERY = "not all and (min-width: 43.8125rem)";

export type MapTab = "quests" | "exits" | "bosses" | "take";

/** How near one spot is shown, and several at most. */
const NEAR = 2.2;
const NEAR_ON_PHONE = 3.4;
const NEAREST_OF_SEVERAL = 4;

/** What the player did with the map they are on. Gone when they pick another. */
interface Look {
  readonly isNight: boolean;
  /** 0 for all floors. */
  readonly floor: number;
  /** The floor to go back to, when the one shown came with the selection. */
  readonly floorBefore: number | null;
  readonly selection: Selection | null;
}
const FIRST_LOOK: Look = { isNight: false, floor: 0, floorBefore: null, selection: null };

/** With nothing selected, and on the floor the player chose. */
const closed = (look: Look): Look => ({
  ...look,
  floor: look.floorBefore ?? look.floor,
  floorBefore: null,
  selection: null,
});

/**
 * The page's state, what it shows for it, and everything a press can change. It starts on the map
 * with the slug `link`, if there is one, so mount it again for another.
 */
export function useMapBoard(data: MapData, questData: QuestData, link: string | undefined) {
  const { gate, profile, hasProfile } = usePlayerProfile();
  const { progress: log } = useQuestProgress();
  const isPhone = useMediaQuery(PHONE_QUERY);
  const book = useMemo(() => questBook(questData), [questData]);
  const progress = useMemo(() => failExcluded(book, log), [book, log]);
  const view = useMemo(() => questView({ book, progress, gate }), [book, progress, gate]);
  const counts = useMemo(() => questMaps(view), [view]);
  const hasQuests = view.yours.length > 0;

  const [kept, setKept] = useState(readChoices);
  const keep = (change: (now: KeptChoices) => KeptChoices) => {
    setKept(change);
    keepChoices(change);
  };
  const [linked] = useState(() => data.maps.find((one) => one.slug === link)?.slug);
  // Following a link is picking its map.
  useEffect(() => {
    if (linked !== undefined) keepChoices((now) => ({ ...now, map: linked }));
  }, [linked]);
  const [slug, setSlug] = useState(() => firstMap(data.maps, counts, linked ?? kept.map));
  const [order] = useState(() => chipOrder(data.maps, counts));
  const map = data.maps.find((one) => one.slug === slug)!;
  const { drawing } = map;

  const hasStepsOn = (on: string) => view.yours.some((quest) => hasStepOn(view, quest, on));
  const [tab, setTab] = useState<MapTab>(() => (hasStepsOn(slug) ? "quests" : "exits"));
  /** Whether the page left the quests for a map without any, and goes back on one with some. */
  const [isAway, setIsAway] = useState(hasQuests && !hasStepsOn(slug));
  const [look, setLook] = useState(FIRST_LOOK);
  const close = useCallback(() => setLook(closed), []);
  const [lastHolds, setHolds] = useState<MapHolds>({});
  const holds = syncHolds(lastHolds, view, slug);
  if (holds !== lastHolds) setHolds(holds);
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const [isBig, setIsBig] = useState(false);

  const { side, layers } = kept;
  // The season is only there while upstream has it.
  const mode = data.gameModes.includes(kept.mode) ? kept.mode : "pvp";
  const { isNight, floor, selection } = look;
  const plan = useMemo(
    () => mapPlan(view, data, map, holds[slug]!, unfolded),
    [view, data, map, holds, slug, unfolded],
  );
  const things = useMemo<Omit<MapThings, "drawing">>(() => {
    const steps = planSteps(plan);
    const nameOf = (to: string) => {
      const name = data.maps.find((one) => one.slug === to)?.name ?? to;
      return { name, shortName: shortName(to, name) };
    };
    return {
      plan,
      placeName: ({ number }) =>
        steps
          .filter(({ places }) => places.some((place) => place.number === number))
          .map((one) => `${one.quest.name}: ${stepText(book, slug, drawing, one).title}`)
          .join("; "),
      exits: exitRows(map, mode, side),
      transits: transitRows(map, side, nameOf),
      bosses: bossRows(map, mode, isNight),
      locks: map.modes[mode].locks,
      stashes: map.stashes,
      keyQuests: questsByKey(steps),
    };
  }, [plan, data, map, mode, side, isNight, book, slug, drawing]);
  const shown = useMemo(
    () => (selection === null ? [] : selectionSpots(selection, things)),
    [selection, things],
  );
  const floors = useMemo(() => drawnFloors(drawing), [drawing]);
  const card = useMemo(
    () =>
      drawing !== null && selection !== null
        ? cardContent(selection, things, (at) => floorText(drawing, at), bossCardText)
        : null,
    [drawing, selection, things],
  );
  const { exits, transits, bosses } = things;
  const homeSpots = useMemo(() => {
    const others = [
      ...exits,
      ...transits.flatMap(({ spots }) => spots),
      ...bosses.flatMap(markedPlaces),
    ];
    return [
      ...plan.places.map(({ u, v }) => ({ u, v, weight: 2 })),
      ...others.map(({ u, v }) => ({ u, v, weight: 1 })),
    ];
  }, [plan, exits, transits, bosses]);
  const camera = useMapCamera({
    drawing,
    isPhone,
    floors: floors.length,
    homeSpots,
    shown,
    cardContent: card,
  });
  useEffect(() => {
    if (!isBig && selection === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (selection !== null) close();
      else setIsBig(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isBig, selection, close]);

  const { wish, goHome } = camera;
  const pickMap = (next: string) => {
    setSlug(next);
    keep((now) => ({ ...now, map: next }));
    setLook(FIRST_LOOK);
    goHome();
    const lacksBosses =
      tab === "bosses" && data.maps.find((one) => one.slug === next)?.drawing === null;
    if ((tab === "quests" && !hasStepsOn(next)) || lacksBosses) {
      setTab("exits");
      setIsAway(true);
    } else if (isAway && tab === "exits" && hasStepsOn(next)) {
      setTab("quests");
      setIsAway(false);
    }
  };
  /** Shows something from a list, as near as it can be shown whole. The same again closes it. */
  const pick = (next: Selection) => {
    if (drawing === null) return;
    if (isSelected(selection, next)) {
      close();
      return;
    }
    const spots = selectionSpots(next, things);
    const on = [...new Set(spots.map((spot) => spot.floor))];
    const only = on.length === 1 && floors.some(({ index }) => index === on[0]) ? on[0]! : 0;
    setLook((now) => ({
      ...now,
      selection: next,
      floor: only,
      floorBefore: now.floorBefore ?? now.floor,
    }));
    const near = isPhone ? NEAR_ON_PHONE : NEAR;
    wish({ spots, most: spots.length === 1 ? near : NEAREST_OF_SEVERAL });
  };
  /** Shows what a mark is, with the map moved only as far as that needs. */
  const pickMark = useCallback(
    (next: Selection, spot: MapSpot, zoom: number) => {
      const spots = selectionSpots(next, things);
      const isAll = next.kind === "boss" || (next.kind === "exit" && spots.length > 1);
      setLook((now) => ({ ...now, selection: next }));
      wish(
        isAll
          ? { spots, most: next.kind === "boss" ? NEAREST_OF_SEVERAL : Math.max(NEAR, zoom) }
          : { nudge: spot },
      );
    },
    [things, wish],
  );

  return {
    book,
    map,
    mode,
    modes: data.gameModes,
    side,
    layers,
    isNight,
    floor,
    floors,
    selection: card === null && drawing !== null ? null : selection,
    card,
    tab,
    plan,
    things,
    camera,
    isPhone,
    isBig,
    hasQuests,
    /** The player's, or `null` with none set. */
    level: hasProfile ? profile.level : null,
    /** How many of the player's quests have a step left here. */
    questCount: counts.find((one) => one.slug === slug)?.count ?? 0,
    choices: useMemo(() => mapChoices(data.maps, counts, order), [data.maps, counts, order]),
    take: useMemo(() => takeTiles(view, slug), [view, slug]),
    pickMap,
    pickMode: (next: GameMode) => {
      keep((now) => ({ ...now, mode: next }));
      close();
    },
    pickSide: (next: Side) => {
      // The ways out are what it changes, so they show.
      keep((now) => ({ ...now, side: next, layers: { ...now.layers, exits: true } }));
      close();
    },
    pickTime: (next: boolean) => setLook((now) => ({ ...closed(now), isNight: next })),
    pickFloor: (next: number) => setLook((now) => ({ ...closed(now), floor: next })),
    pickTab: (next: MapTab) => {
      setTab(next);
      setIsAway(false);
    },
    toggleLayer: (layer: Layer) => {
      const isOn = !layers[layer];
      keep((now) => ({ ...now, layers: { ...now.layers, [layer]: isOn } }));
    },
    toggleFold: (quest: string) => {
      const next = new Set(unfolded);
      if (!next.delete(quest)) next.add(quest);
      setUnfolded(next);
      close();
    },
    pick,
    pickMark,
    close,
    showWhole: () => {
      goHome();
      setLook((now) => ({ ...now, floor: 0, floorBefore: null }));
    },
    toggleBig: () => setIsBig(!isBig),
    /** Ticks a step, or takes the tick back, from what is stored now. */
    tick: ({ key, step }: MapStep) => {
      const { progress: now } = readQuestProgress();
      const isDone = stepCount(now, step) >= step.count;
      const next = setStepCount(now, step, isDone ? 0 : step.count);
      setQuestProgress(next);
      if (selection?.kind !== "place" || card === null) return;
      if (card.steps.every((one) => (one.key === key ? !isDone : one.isDone))) close();
    },
  };
}

export type MapBoardState = ReturnType<typeof useMapBoard>;
