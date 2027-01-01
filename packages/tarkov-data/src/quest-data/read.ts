import { z } from "zod";
import { read, type AmmoDocuments } from "../ammo-data/read.js";
import type { Fail } from "../snapshot/records.js";

/** The translated upstream documents the quest data is built from. */
export interface QuestDocuments extends AmmoDocuments {
  readonly maps: { readonly maps: Record<string, unknown> };
}

const ids = z.array(z.string());
const places = z.array(z.object({ map: z.string() }));
const gearItems = z.array(z.object({ id: z.string() }));
const base = {
  id: z.string(),
  description: z.string().min(1),
  optional: z.boolean(),
  requiredKeys: z.array(ids.min(1)).default([]),
};
const counted = { ...base, count: z.number().int().positive() };
const placed = { maps: ids, zones: places };
const held = { items: ids.min(1), foundInRaid: z.boolean() };

/** Every type of objective upstream sends, with the fields a step is read from. */
const STEP_SCHEMAS = {
  buildWeapon: z.object({ ...counted, item: z.string() }),
  dialogue: z.object(counted),
  experience: z.object({ ...counted, ...placed }),
  extract: z.object({ ...counted, maps: ids, wearing: z.array(gearItems).default([]) }),
  findItem: z.object({ ...counted, ...placed, ...held }),
  findQuestItem: z.object({ ...counted, maps: ids, possibleLocations: places }),
  giveItem: z.object({ ...counted, ...held }),
  giveQuestItem: z.object({ ...counted, maps: ids }),
  globalVariable: z.object(counted),
  mark: z.object({ ...counted, ...placed, markerItem: z.string() }),
  plantItem: z.object({ ...counted, ...placed, ...held }),
  plantQuestItem: z.object({ ...counted, ...placed }),
  sellItem: z.object(counted),
  shoot: z.object({
    ...counted,
    ...placed,
    usingWeapon: ids,
    usingWeaponMods: z.array(ids),
    wearing: z.array(gearItems),
    notWearing: gearItems,
  }),
  skill: z.object(base),
  taskStatus: z.object(base),
  traderLevel: z.object(base),
  traderStanding: z.object(base),
  useItem: z.object({ ...counted, ...placed, useAny: ids.min(1) }),
  visit: z.object({ ...base, ...placed }),
} as const;

export type StepType = keyof typeof STEP_SCHEMAS;

export const isStepType = (type: unknown): type is StepType =>
  typeof type === "string" && Object.hasOwn(STEP_SCHEMAS, type);

type Places = readonly { readonly map: string }[];
type GearItems = readonly { readonly id: string }[];

/** An objective of any type. A field its type does not have is empty. */
export interface RawStep {
  readonly id: string;
  readonly type: StepType;
  readonly description: string;
  readonly optional: boolean;
  readonly count: number;
  readonly maps: readonly string[];
  readonly zones: Places;
  readonly possibleLocations: Places;
  readonly items: readonly string[];
  readonly foundInRaid: boolean;
  readonly requiredKeys: readonly (readonly string[])[];
  readonly usingWeapon: readonly string[];
  readonly usingWeaponMods: readonly (readonly string[])[];
  readonly wearing: readonly GearItems[];
  readonly notWearing: GearItems;
}

const NO_FIELDS = {
  count: 1,
  maps: [],
  zones: [],
  possibleLocations: [],
  items: [],
  foundInRaid: false,
  requiredKeys: [],
  usingWeapon: [],
  usingWeaponMods: [],
  wearing: [],
  notWearing: [],
};

/** What {@link STEP_SCHEMAS} give: a step without the fields its type does not have. */
type StepFields = Pick<RawStep, "id" | "description" | "optional"> &
  Partial<RawStep> & { markerItem?: string; item?: string; useAny?: string[] };

/** Read one objective, or report what is wrong with it and return `null`. */
export function readStep(raw: unknown, at: string, fail: Fail): RawStep | null {
  const type = (raw as { type?: unknown } | null)?.type;
  if (!isStepType(type)) {
    fail(`${at}: unknown objective type ${JSON.stringify(type)}`);
    return null;
  }
  const fields = read(STEP_SCHEMAS[type] as z.ZodType<StepFields>, raw, at, fail);
  if (fields === null) return null;
  const { markerItem, item, useAny, ...rest } = fields;
  // A step is done with one list of items, whatever upstream calls it.
  const one = markerItem ?? item;
  const items = one === undefined ? (useAny ?? rest.items ?? []) : [one];
  return { ...NO_FIELDS, ...rest, type, items };
}

const status = z.enum(["complete", "active", "failed"]);
const itemCount = z.object({ item: z.string(), count: z.number().int().positive() });

/** What fails a quest. Upstream sends the same types as for objectives, and no text. */
const failSchema = z.union([
  z.object({
    type: z.literal("taskStatus"),
    task: z.string(),
    // The only status the page knows how to act on.
    status: z.tuple([z.literal("complete")]),
  }),
  z
    .object({
      type: z.string().refine((type) => type !== "taskStatus"),
      id: z.string(),
      count: z.number().int().positive().default(1),
      exitStatus: ids.optional(),
    })
    .refine(({ type, exitStatus = [] }) => type !== "extract" || exitStatus.length > 0, {
      path: ["exitStatus"],
      error: "an extract condition needs one",
    }),
]);

const unlocks = {
  offerUnlock: z.array(
    z.object({ item: z.string(), trader: z.string(), level: z.number().int().positive() }),
  ),
  craftUnlock: z.array(
    z.object({ item: z.string(), station: z.string(), level: z.number().int().positive() }),
  ),
};

export const questSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  normalizedName: z.string().min(1),
  trader: z.string(),
  wikiLink: z.string().nullish(),
  factionName: z.enum(["Any", "USEC", "BEAR"]),
  minPlayerLevel: z.number().int().nonnegative(),
  requiredPrestige: z.string().nullish(),
  kappaRequired: z.boolean(),
  experience: z.number().int().nonnegative(),
  taskRequirements: z.array(z.object({ task: z.string(), status: z.array(status).min(1) })),
  traderRequirements: z.array(
    z.discriminatedUnion("requirementType", [
      z.object({
        requirementType: z.literal("level"),
        trader: z.string(),
        compareMethod: z.literal(">="),
        value: z.number().int().positive(),
      }),
      z.object({
        requirementType: z.literal("reputation"),
        trader: z.string(),
        compareMethod: z.enum([">=", "<=", "<", ">"]),
        value: z.number(),
      }),
    ]),
  ),
  otherRequirements: z
    .array(
      z.discriminatedUnion("type", [
        z.object({ type: z.literal("globalVariable") }),
        z.object({ type: z.literal("dialogue") }),
        z
          .object({
            type: z.literal("questPool"),
            compareMethod: z.literal(">="),
            value: z.number().int().positive(),
            quests: ids,
          })
          .refine((pool) => pool.value <= pool.quests.length, {
            error: ({ input }) => {
              const pool = input as { value: number; quests: string[] };
              return `asks for ${pool.value} of ${pool.quests.length} quests`;
            },
          }),
      ]),
    )
    .default([]),
  objectives: z.array(z.unknown()).min(1),
  failConditions: z.array(failSchema),
  startRewards: z.object({ items: z.array(itemCount), ...unlocks }),
  finishRewards: z.object({
    items: z.array(itemCount),
    traderStanding: z.array(z.object({ trader: z.string(), standing: z.number() })),
    ...unlocks,
    skillLevelReward: z.array(z.object({ skill: z.string(), level: z.number().positive() })),
    traderUnlock: ids,
    customization: z.array(z.unknown()),
    achievement: z.array(z.unknown()),
  }),
});
export type RawQuest = z.infer<typeof questSchema>;
