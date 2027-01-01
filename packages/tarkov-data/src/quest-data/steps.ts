import type { Fail } from "../snapshot/records.js";
import { gearChoices, gearLabel, needsGear, pictureOf, WRITTEN_LABELS } from "./gear.js";
import { readStep, type QuestDocuments, type RawStep, type StepType } from "./read.js";
import { mapReader } from "./maps.js";
import type { QuestData, QuestStep } from "./types.js";

/** Where a step without a map is done. */
const ELSEWHERE: Readonly<Record<StepType, QuestStep["where"]>> = {
  buildWeapon: "noRaid",
  dialogue: "noRaid",
  experience: "anyRaid",
  extract: "anyRaid",
  findItem: "noRaid",
  findQuestItem: "unlisted",
  giveItem: "noRaid",
  giveQuestItem: "noRaid",
  globalVariable: "noRaid",
  mark: "unlisted",
  plantItem: "unlisted",
  plantQuestItem: "unlisted",
  sellItem: "noRaid",
  shoot: "anyRaid",
  skill: "noRaid",
  taskStatus: "noRaid",
  traderLevel: "noRaid",
  traderStanding: "noRaid",
  useItem: "anyRaid",
  visit: "unlisted",
};

const sameItems = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((id) => b.includes(id));

/**
 * One step for each "find X" and "hand over X" of the same items and count, wherever the two sit
 * in the quest: it is one thing to do. It keeps the first one's place and the find's text.
 */
function mergeHandOvers(steps: readonly QuestStep[]): QuestStep[] {
  const merged = [...steps];
  for (const give of steps.filter((step) => step.kind === "handIn")) {
    const at = merged.findIndex(
      (find) =>
        find.kind === "findItem" &&
        find.count === give.count &&
        find.optional === give.optional &&
        sameItems(find.items, give.items),
    );
    if (at < 0) continue;
    const find = merged[at]!;
    const from = merged.indexOf(give);
    merged[Math.min(at, from)] = {
      ...find,
      ids: [...find.ids, ...give.ids],
      kind: "handIn",
      foundInRaid: find.foundInRaid || give.foundInRaid,
      where: find.maps.length > 0 ? "map" : "anyRaid",
    };
    merged.splice(Math.max(at, from), 1);
  }
  return merged;
}

/**
 * An item that need not be found in raid is looked for on the quest's map, when it has just one.
 * Not a key, which is `unlisted`: it is often found on another map than the door it opens.
 */
function placeFinds(steps: readonly QuestStep[]): QuestStep[] {
  const maps = [...new Set(steps.flatMap((step) => step.maps))];
  if (maps.length !== 1) return [...steps];
  return steps.map((step) =>
    step.kind === "findItem" && step.where === "noRaid" ? { ...step, maps, where: "map" } : step,
  );
}

/** Reads the steps of a quest. `itemName` names an item the quest data then holds. */
export function stepReader(
  docs: QuestDocuments,
  itemName: (id: string, at: string) => string,
  fail: Fail,
): {
  maps: QuestData["maps"];
  stepsOf: (objectives: readonly unknown[], at: string) => QuestStep[];
  /** The hand-written labels no step uses, once every quest is read. */
  staleLabels: () => string[];
} {
  const { maps, placeOf } = mapReader(docs, fail);
  const seen = new Set<string>();

  const gearOf = (step: RawStep, at: string): QuestStep["gear"] => {
    if (!needsGear(step)) return null;
    const choices = gearChoices(step);
    for (const id of choices) {
      if (docs.items.items[id] === undefined) {
        fail(`${at}: item ${id} is not in the items document`);
        return null;
      }
    }
    const label = WRITTEN_LABELS.get(step.id) ?? gearLabel(step.description);
    const nameOf = (id: string) => String((docs.items.items[id] as { name?: unknown }).name);
    const item = pictureOf(label, choices, nameOf);
    if (item !== null) itemName(item, at);
    return { label, item };
  };

  const isKey = (id: string): boolean => {
    const types = (docs.items.items[id] as { types?: unknown } | undefined)?.types;
    return Array.isArray(types) && types.includes("keys");
  };

  const whereOf = (raw: RawStep, place: Pick<QuestStep, "maps">): QuestStep["where"] => {
    if (place.maps.length > 0) return "map";
    if (raw.foundInRaid) return "anyRaid";
    return raw.type === "findItem" && raw.items.every(isKey) ? "unlisted" : ELSEWHERE[raw.type];
  };

  const stepOf = (raw: RawStep, at: string): QuestStep => {
    const place = placeOf(raw, at);
    for (const id of [...raw.items, ...raw.requiredKeys.flat()]) itemName(id, at);
    return {
      ids: [raw.id],
      kind: raw.type === "giveItem" ? "handIn" : raw.type,
      text: raw.description,
      count: raw.count,
      optional: raw.optional,
      ...place,
      foundInRaid: raw.foundInRaid,
      items: raw.items,
      keys: raw.requiredKeys,
      gear: gearOf(raw, at),
      where: whereOf(raw, place),
    };
  };

  return {
    maps,
    stepsOf: (objectives, at) => {
      const steps = objectives.flatMap((raw, index) => {
        const step = readStep(raw, `${at}: objectives[${index}]`, fail);
        if (step === null) return [];
        const stepAt = `${at}: objective ${step.id}`;
        // Progress is kept by objective id, so two steps cannot share one.
        if (seen.has(step.id)) fail(`${stepAt}: is listed twice`);
        seen.add(step.id);
        // The text's translation key is the objective's own id.
        if (step.description === step.id) {
          fail(`${stepAt}: text is still its translation key; the _en document did not apply`);
        }
        return [stepOf(step, stepAt)];
      });
      return placeFinds(mergeHandOvers(steps));
    },
    staleLabels: () =>
      [...WRITTEN_LABELS.keys()]
        .filter((id) => !seen.has(id))
        .map((id) => `tasks: no objective is ${id}, which has a hand-written gear label`),
  };
}
