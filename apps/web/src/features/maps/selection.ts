import type { MapSpot } from "@tarkov/data";
import { markedPlaces, type BossRow } from "./bosses.js";
import type { ExitRow, TransitRow } from "./exits.js";
import type { MapThings } from "./marks.js";
import { planSteps, type MapPlace, type MapStep } from "./places.js";

/** What the player picked on the map or in a list. */
export type Selection =
  | { readonly kind: "step"; readonly key: string }
  /** Places drawn as one. `spots` has one of the spots of each, as their numbers can change. */
  | { readonly kind: "place"; readonly spots: readonly string[] }
  | { readonly kind: "exit"; readonly id: string }
  | { readonly kind: "transit"; readonly to: string }
  /** `all`: the ones whose mark it is, when it was picked on the map. */
  | { readonly kind: "boss"; readonly name: string; readonly all: readonly string[] }
  | { readonly kind: "lock"; readonly item: string; readonly at: number };

const idOf = (selection: Selection): string => {
  switch (selection.kind) {
    case "step":
      return selection.key;
    case "place":
      return selection.spots.join();
    case "exit":
      return selection.id;
    case "transit":
      return selection.to;
    case "boss":
      return selection.name;
    case "lock":
      return `${selection.item} ${selection.at}`;
  }
};

export const isSelected = (now: Selection | null, one: Selection): boolean =>
  now !== null && now.kind === one.kind && idOf(now) === idOf(one);

/** Whether a place is part of what is picked. */
export const isPlacePicked = (
  selection: Selection | null,
  { steps, spots }: Pick<MapPlace, "steps" | "spots">,
): boolean =>
  (selection?.kind === "step" && steps.includes(selection.key)) ||
  (selection?.kind === "place" && selection.spots.some((spot) => spots.includes(spot)));

/** A step on the card. `floor` is set where the card has steps on more than one. */
export type CardStep = MapStep & { readonly floor?: string };

/** What the card says about a selection: steps to tick, or a few lines. */
export interface CardContent {
  readonly steps: readonly CardStep[];
  readonly lines: readonly { readonly title: string; readonly text: string }[];
}

const exitText = ({ need }: ExitRow, floor: string): string =>
  [need || "Nothing needed that we know of", ...(floor === "" ? [] : [floor])].join(". ");

const transitText = ({ need }: TransitRow): string =>
  need || "Keep playing there with what you carry";

/** The steps at some places. At ones above each other, each says at which of them it is. */
function stepsAt(
  selection: Selection,
  steps: readonly MapStep[],
  floorText: (floor: number) => string,
): readonly CardStep[] {
  const here = steps.flatMap((step) => {
    const places = step.places.filter((place) => isPlacePicked(selection, place));
    return places.length === 0 ? [] : [{ step, places }];
  });
  const floors = new Set(here.flatMap(({ places }) => places.map(({ floor }) => floor)));
  if (floors.size < 2) return here.map(({ step }) => step);
  return here.map(({ step, places }) => {
    const names = new Set(places.map(({ floor }) => floorText(floor) || "Ground floor"));
    return { ...step, places, floor: [...names].join(" and ") };
  });
}

/** The card for a selection, or `null` once what it was about is gone. */
export function cardContent(
  selection: Selection,
  things: Omit<MapThings, "drawing" | "stashes">,
  floorText: (floor: number) => string,
  bossText: (boss: BossRow) => string,
): CardContent | null {
  const lines = (...all: CardContent["lines"]) => ({ steps: [], lines: all });
  switch (selection.kind) {
    case "step":
    case "place": {
      const all = planSteps(things.plan);
      const steps =
        selection.kind === "step"
          ? all.filter(({ key }) => key === selection.key)
          : stepsAt(selection, all, floorText);
      return steps.length === 0 ? null : { steps, lines: [] };
    }
    case "exit": {
      const exit = things.exits.find(({ id }) => id === selection.id);
      return exit ? lines({ title: exit.name, text: exitText(exit, floorText(exit.floor)) }) : null;
    }
    case "transit": {
      const transit = things.transits.find(({ to }) => to === selection.to);
      return transit ? lines({ title: `To ${transit.name}`, text: transitText(transit) }) : null;
    }
    case "boss": {
      const named = selection.all.flatMap(
        (name) => things.bosses.find((boss) => boss.name === name) ?? [],
      );
      return named.length === 0
        ? null
        : lines(...named.map((boss) => ({ title: boss.name, text: bossText(boss) })));
    }
    case "lock": {
      const lock = things.locks.find(({ item }) => item === selection.item);
      if (lock === undefined) return null;
      const quest = things.keyQuests.get(lock.item);
      return lines({
        title: lock.key,
        text: `Locked door, opens with this key${quest === undefined ? "" : `. For ${quest}`}`,
      });
    }
  }
}

/** Everywhere a selection is, to have all of it in view. */
export function selectionSpots(
  selection: Selection,
  { plan, exits, transits, bosses, locks }: Omit<MapThings, "drawing" | "stashes">,
): readonly MapSpot[] {
  switch (selection.kind) {
    case "step":
      return planSteps(plan).find(({ key }) => key === selection.key)?.places ?? [];
    case "place":
      return plan.places.filter((place) => isPlacePicked(selection, place));
    case "exit": {
      const exit = exits.find(({ id }) => id === selection.id);
      return exit ? [exit, ...exit.switches] : [];
    }
    case "transit":
      return transits.find(({ to }) => to === selection.to)?.spots ?? [];
    case "boss": {
      const boss = bosses.find(({ name }) => name === selection.name);
      return boss ? markedPlaces(boss) : [];
    }
    case "lock":
      return (
        locks
          .find(({ item }) => item === selection.item)
          ?.spots.slice(selection.at, selection.at + 1) ?? []
      );
  }
}
