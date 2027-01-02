import type { MapData, Quest, QuestStep } from "@tarkov/data";
import { holdMap, mapPlan, mapStepKey, planSteps } from "../maps/places.js";
import { placeOf, type QuestMap } from "../quests/maps.js";
import { stepCount, stepLine, stepsLeft } from "../quests/steps.js";
import type { QuestView } from "../quests/view.js";
import { plural } from "../text/words.js";
import type { RaidPlace } from "./raid-crop.js";

/** With fewer quests than this there is room for all of their steps. */
const FEW_QUESTS = 3;

/** A quest, and what it asks for on a raid. */
export interface RaidRow {
  readonly quest: Quest;
  /** Its number on the map, or `null` when nothing it asks for has one place. */
  readonly number: number | null;
  /** The first step left, or every one. */
  readonly lines: readonly string[];
  /** "2/5", "3 steps", or "". */
  readonly side: string;
}

const countText = (view: QuestView, step: QuestStep): string =>
  step.count > 1
    ? `${stepCount(view.progress, step).toLocaleString("en-US")}/${step.count.toLocaleString("en-US")}`
    : "";

function raidRow(
  view: QuestView,
  quest: Quest,
  steps: readonly QuestStep[],
  { map, number, isLong }: { map: string | null; number: number | null; isLong: boolean },
): RaidRow {
  const line = (step: QuestStep) => stepLine(view.book, step, map);
  const [first] = steps;
  if (first === undefined) return { quest, number, lines: [], side: "" };
  if (isLong && steps.length > 1) {
    const counted = (step: QuestStep) => {
      const count = countText(view, step);
      return count === "" ? line(step) : `${line(step)} (${count})`;
    };
    return { quest, number, lines: steps.map(counted), side: "" };
  }
  const side = countText(view, first) || (steps.length > 1 ? plural(steps.length, "step") : "");
  return { quest, number, lines: [line(first)], side };
}

/** What the player's quests ask for on one map. */
export interface RaidPlan {
  /** The ones with a place to go first, numbered in that order. */
  readonly rows: readonly RaidRow[];
  /** Where the numbered ones are done. An optional step is not listed, and has none. */
  readonly places: readonly RaidPlace[];
}

export function raidPlan(view: QuestView, maps: MapData | null, slug: string): RaidPlan {
  const map = maps?.maps.find((one) => one.slug === slug);
  const plan =
    maps === null || map === undefined
      ? undefined
      : mapPlan(view, maps, map, holdMap(view, slug), new Set());
  const placed = new Set(
    (plan ? planSteps(plan) : []).filter(({ places }) => places.length > 0).map(({ key }) => key),
  );
  const isPlaced = (quest: Quest) => (step: QuestStep) => placed.has(mapStepKey(quest, step));
  const here = view.yours.flatMap((quest) => {
    const steps = stepsLeft(view.progress, quest).filter((step) => step.maps.includes(slug));
    return steps.length === 0 ? [] : [{ quest, steps }];
  });
  const numbered = here.filter(({ quest, steps }) => steps.some(isPlaced(quest)));
  const others = here.filter((one) => !numbered.includes(one));
  const isLong = here.length < FEW_QUESTS;
  const numberOf = new Map(numbered.map(({ quest }, i) => [quest, i + 1]));
  return {
    rows: [...numbered, ...others].map(({ quest, steps }) => {
      // What the number on the map is for comes first.
      const first = steps.filter(isPlaced(quest));
      const ordered = [...first, ...steps.filter((step) => !first.includes(step))];
      return raidRow(view, quest, ordered, {
        map: slug,
        number: numberOf.get(quest) ?? null,
        isLong,
      });
    }),
    places: (plan?.places ?? [])
      .map(({ u, v, steps }) => ({
        u,
        v,
        quests: numbered
          .filter(({ quest, steps: left }) =>
            left.some((step) => steps.includes(mapStepKey(quest, step))),
          )
          .map(({ quest }) => numberOf.get(quest)!),
      }))
      .filter(({ quests }) => quests.length > 0),
  };
}

/** The player's quests that need a raid, on any map (`anyMap`) or one the data doesn't name. */
export function looseRows(view: QuestView, place: "anyMap" | "unlisted"): readonly RaidRow[] {
  const quests = view.yours.filter((quest) => placeOf(view, quest, "") === place);
  return quests.map((quest) =>
    raidRow(
      view,
      quest,
      stepsLeft(view.progress, quest).filter(
        ({ where }) => where === (place === "anyMap" ? "anyRaid" : "unlisted"),
      ),
      { map: null, number: null, isLong: quests.length < FEW_QUESTS },
    ),
  );
}

/** How many of the player's quests are on a map, as a sentence. */
export function whyText({ slug, count }: QuestMap, all: number, maps: readonly QuestMap[]): string {
  if (all === 1) return "Your only quest is here.";
  const some =
    count === all
      ? `${all === 2 ? "Both" : `All ${all}`} of your quests are here`
      : `${count} of your ${all} quests ${count === 1 ? "is" : "are"} here`;
  const others = maps.filter((map) => map.slug !== slug);
  const isMost = others.length > 0 && others.every((map) => map.count < count);
  return `${some}${isMost ? ", more than on any other map" : ""}.`;
}

/** The same for a player with no quest on a particular map, of whose quests `count` need a raid. */
export function looseText(count: number, all: number): string {
  if (all === 1) {
    return count === 0
      ? "Your only quest doesn’t need a raid."
      : "Your only quest doesn’t need a particular map.";
  }
  if (count === 0) return "None of them needs a raid.";
  return count === all
    ? "None of them needs a particular map."
    : `${count} of your ${all} quests ${count === 1 ? "needs" : "need"} a raid, but no particular map.`;
}

export const allQuestsText = (all: number): string =>
  all === 1 ? "All quests" : `All ${all} quests`;
