import type { GameMap, MapData, MapDrawing, MapSpot, Quest, QuestStep } from "@tarkov/data";
import { stepCount, stepsLeft } from "../quests/steps.js";
import type { QuestView } from "../quests/view.js";

/** Steps this near each other, in metres, are done at one place with one number. */
const ONE_PLACE = 16;
/** More optional steps than this in one quest start folded away. */
const MOST_OPTIONAL = 2;

/** A numbered place on the map, for every step that is done there. */
export interface MapPlace extends MapSpot {
  readonly number: number;
  /** Keys of the steps. */
  readonly steps: readonly string[];
  /** The steps' own spots that are here, as "key index": the place by them, whatever its number. */
  readonly spots: readonly string[];
}

/** One step of the player's quests, as the page lists it. */
export interface MapStep {
  readonly key: string;
  readonly quest: Quest;
  readonly step: QuestStep;
  /** Where it can be done. Empty for one that has no known place, or was done before. */
  readonly places: readonly MapPlace[];
  readonly count: number;
  readonly isDone: boolean;
}

export interface MapQuest {
  readonly quest: Quest;
  readonly steps: readonly MapStep[];
  /** How many optional steps can be folded away. 0 when there are too few to. */
  readonly foldable: number;
  readonly isFolded: boolean;
}

/** What the player's quests ask for on one map. */
export interface MapPlan {
  readonly quests: readonly MapQuest[];
  readonly places: readonly MapPlace[];
  /** Steps with no one place to do them. Empty on a map without a drawing, where none has one. */
  readonly anywhere: readonly MapStep[];
}

/** How a map was when the player came to it, so that ticking moves and renumbers nothing. */
export interface MapHold {
  readonly quests: ReadonlySet<string>;
  /** Keys of the steps that were done. They have no number. */
  readonly done: ReadonlySet<string>;
}

export const mapStepKey = (quest: Quest, step: QuestStep): string =>
  `${quest.slug} ${step.ids.at(-1) ?? ""}`;

const isHere = (step: QuestStep, map: string) => step.maps.includes(map);

/** Whether a quest has a step left on a map. */
export const hasStepOn = (view: QuestView, quest: Quest, map: string): boolean =>
  stepsLeft(view.progress, quest).some((step) => isHere(step, map));

const isStepDone = (view: QuestView, step: QuestStep): boolean =>
  stepCount(view.progress, step) >= step.count;

/** Keys of the steps of some quests that are done, or that aren't. */
const stepKeys = (view: QuestView, quests: readonly Quest[], isDone: boolean): string[] =>
  quests.flatMap((quest) =>
    quest.steps
      .filter((step) => isStepDone(view, step) === isDone)
      .map((step) => mapStepKey(quest, step)),
  );

export const holdMap = (view: QuestView, map: string): MapHold => ({
  quests: new Set(
    view.yours.filter((quest) => hasStepOn(view, quest, map)).map((quest) => quest.slug),
  ),
  done: new Set(stepKeys(view, view.yours, true)),
});

/** By the map's slug. */
export type MapHolds = Readonly<Record<string, MapHold>>;

/**
 * The holds after the quest log changed, here or in another tab, with the player on `map`. A step
 * that was undone gets its number on every map. A quest that was added is held like the others.
 * The same object when there is nothing to change.
 */
export function syncHolds(holds: MapHolds, view: QuestView, map: string): MapHolds {
  const held = holds[map];
  if (held === undefined) return syncHolds({ ...holds, [map]: holdMap(view, map) }, view, map);
  const undone = stepKeys(view, view.yours, false);
  const added = view.yours.filter(
    (quest) => !held.quests.has(quest.slug) && hasStepOn(view, quest, map),
  );
  const isSame =
    added.length === 0 &&
    Object.values(holds).every(({ done }) => !undone.some((key) => done.has(key)));
  if (isSame) return holds;
  const gone = new Set(undone);
  return Object.fromEntries(
    Object.entries(holds).map(([slug, { quests, done }]) => {
      const came = slug === map ? added : [];
      return [
        slug,
        {
          quests: new Set([...quests, ...came.map((quest) => quest.slug)]),
          done: new Set([
            ...[...done].filter((key) => !gone.has(key)),
            ...stepKeys(view, came, true),
          ]),
        },
      ];
    }),
  );
}

/** How far apart two spots of a drawing are, in metres of the game. */
export const metresBetween = (
  { width, height, metres }: Pick<MapDrawing, "width" | "height" | "metres">,
  a: MapSpot,
  b: MapSpot,
): number => Math.hypot((a.u - b.u) * metres, ((a.v - b.v) * metres * height) / width);

function spotsOf(data: Pick<MapData, "places">, step: QuestStep, map: string): MapSpot[] {
  return step.ids.flatMap((id) => (data.places[id] ?? []).filter((spot) => spot.map === map));
}

interface Row {
  readonly step: QuestStep;
  readonly key: string;
  readonly spots: readonly MapSpot[];
}

/** The steps of a quest to list for a map. An optional one where the quest leads anyway is not. */
function rowsOf(
  data: Pick<MapData, "places">,
  { slug, drawing }: GameMap,
  quest: Quest,
): readonly Row[] {
  const rows = quest.steps
    .filter((step) => isHere(step, slug))
    .map((step) => ({
      step,
      key: mapStepKey(quest, step),
      spots: drawing === null ? [] : spotsOf(data, step, slug),
    }));
  if (drawing === null) return rows;
  const asked = rows.filter(({ step }) => !step.optional).flatMap(({ spots }) => spots);
  return rows.filter(
    ({ step, spots }) =>
      !step.optional ||
      spots.length === 0 ||
      !spots.every((a) => asked.some((b) => metresBetween(drawing, a, b) < ONE_PLACE)),
  );
}

/** Numbers places in the order they are asked for, and gives a near one the number it has. */
function numberer(drawing: MapDrawing | null) {
  const places: (MapSpot & { number: number; steps: string[]; spots: string[] })[] = [];
  return {
    places,
    at: (key: string, spots: readonly MapSpot[]): MapPlace[] => [
      ...new Set(
        spots.map((spot, i) => {
          const near = places.find(
            (place) =>
              place.floor === spot.floor &&
              drawing !== null &&
              metresBetween(drawing, place, spot) < ONE_PLACE,
          );
          const { u, v, floor } = spot;
          const place = near ?? { u, v, floor, number: places.length + 1, steps: [], spots: [] };
          if (near === undefined) places.push(place);
          if (!place.steps.includes(key)) place.steps.push(key);
          place.spots.push(`${key} ${i}`);
          return place;
        }),
      ),
    ],
  };
}

/**
 * The player's steps on a map, and a number for every place to go. Numbers run as the list does,
 * and those of optional steps that can be folded away come last, so that folding changes none.
 */
export function mapPlan(
  view: QuestView,
  data: Pick<MapData, "places">,
  map: GameMap,
  hold: MapHold,
  unfolded: ReadonlySet<string>,
): MapPlan {
  const { drawing } = map;
  const quests = view.yours
    .filter((quest) => hold.quests.has(quest.slug) || hasStepOn(view, quest, map.slug))
    .map((quest) => {
      const rows = rowsOf(data, map, quest);
      const isAnywhere = ({ spots }: Row) => drawing !== null && spots.length === 0;
      const listed = rows.filter((row) => !isAnywhere(row));
      const optional = listed.filter(({ step }) => step.optional).length;
      return {
        quest,
        listed,
        anywhere: rows.filter(isAnywhere),
        foldable: optional > MOST_OPTIONAL ? optional : 0,
      };
    });

  const numbers = numberer(drawing);
  const at = new Map<string, readonly MapPlace[]>();
  const number = (rows: readonly Row[]) => {
    for (const { key, step, spots } of rows) {
      if (!(hold.done.has(key) && isStepDone(view, step))) at.set(key, numbers.at(key, spots));
    }
  };
  for (const { listed, foldable } of quests) {
    number(foldable > 0 ? listed.filter(({ step }) => !step.optional) : listed);
  }
  for (const { quest, listed, foldable } of quests) {
    if (foldable > 0 && unfolded.has(quest.slug)) {
      number(listed.filter(({ step }) => step.optional));
    }
  }

  const stepOf = (quest: Quest, { key, step }: Row): MapStep => {
    const count = stepCount(view.progress, step);
    return { key, quest, step, places: at.get(key) ?? [], count, isDone: count >= step.count };
  };
  return {
    places: numbers.places,
    anywhere: quests.flatMap(({ quest, anywhere }) => anywhere.map((row) => stepOf(quest, row))),
    quests: quests.flatMap(({ quest, listed, foldable }) => {
      if (listed.length === 0) return [];
      const isFolded = foldable > 0 && !unfolded.has(quest.slug);
      const shown = isFolded ? listed.filter(({ step }) => !step.optional) : listed;
      return [{ quest, steps: shown.map((row) => stepOf(quest, row)), foldable, isFolded }];
    }),
  };
}

export const planSteps = ({ quests, anywhere }: MapPlan): readonly MapStep[] => [
  ...quests.flatMap(({ steps }) => steps),
  ...anywhere,
];

/** A quest with a step left that needs a key, by the key's id. */
export const questsByKey = (steps: readonly MapStep[]): ReadonlyMap<string, string> =>
  new Map(
    steps
      .filter(({ isDone }) => !isDone)
      .flatMap(({ quest, step }) => step.keys.flat().map((key) => [key, quest.name] as const)),
  );

/** The places with something left to do. */
export function openPlaces(plan: MapPlan): readonly MapPlace[] {
  const left = new Set(
    planSteps(plan)
      .filter((step) => !step.isDone)
      .map((step) => step.key),
  );
  return plan.places.filter((place) => place.steps.some((key) => left.has(key)));
}

/** "3", "3–8", "4, 6, 7", or "5 places" for more that don't follow each other. */
export function numbersText(numbers: readonly number[]): string {
  const [first] = numbers;
  const last = numbers.at(-1);
  if (first === undefined || last === undefined) return "";
  if (numbers.length === 1) return String(first);
  if (numbers.every((number, i) => number === first + i)) return `${first}–${last}`;
  return numbers.length < 4 ? numbers.join(", ") : `${numbers.length} places`;
}
