import { z } from "zod";

/** Every figure upstream can limit on a quest's gun. */
export const QUEST_STATS = [
  "accuracy",
  "durability",
  "effectiveDistance",
  "ergonomics",
  "height",
  "magazineCapacity",
  "muzzleVelocity",
  "recoil",
  "weight",
  "width",
] as const;
export type QuestStat = (typeof QUEST_STATS)[number];

const limitSchema = z.object({
  value: z.number().nonnegative(),
  compareMethod: z.enum([">=", "<="]),
});

/** A `buildWeapon` objective as `json.tarkov.dev/regular/tasks` sends it. */
const buildObjectiveSchema = z.object({
  item: z.string(),
  containsAll: z.array(z.string()),
  containsCategory: z.array(z.string()),
  // Strict: a limit upstream adds and this list lacks would otherwise be a rule no player is
  // told about.
  buildAttributes: z.strictObject({
    accuracy: limitSchema,
    durability: limitSchema,
    effectiveDistance: limitSchema,
    ergonomics: limitSchema,
    height: limitSchema,
    magazineCapacity: limitSchema,
    muzzleVelocity: limitSchema,
    recoil: limitSchema,
    weight: limitSchema,
    width: limitSchema,
  }),
});

/** What a task says about who gets it and when. */
export const questGateSchema = z.object({
  minPlayerLevel: z.number().int().nonnegative(),
  factionName: z.enum(["Any", "USEC", "BEAR"]),
  taskRequirements: z.array(
    z.object({ task: z.string(), status: z.array(z.enum(["active", "complete", "failed"])) }),
  ),
  traderRequirements: z.array(
    z.object({ requirementType: z.string(), value: z.number(), trader: z.string() }),
  ),
  otherRequirements: z.array(z.unknown()),
});
export type RawQuestGate = z.infer<typeof questGateSchema>;

/** One limit on the finished gun. */
export interface QuestLimit {
  readonly stat: QuestStat;
  readonly compare: ">=" | "<=";
  readonly value: number;
}

/** One gun a Gunsmith quest asks for. */
export interface QuestBuild {
  readonly weaponId: string;
  /** In {@link QUEST_STATS} order. A stat upstream limits to 0 is not limited, so not listed. */
  readonly limits: readonly QuestLimit[];
  /** Part ids that must all be on it. */
  readonly parts: readonly string[];
  /** Keys of `partTypes`: at least one part of each must be on it. */
  readonly partTypes: readonly string[];
}

/** A quest that asks the player to hand over a built gun. */
export interface GunsmithQuest {
  readonly name: string;
  readonly normalizedName: string;
  /** The trader's `normalizedName`. */
  readonly trader: string;
  /** Set when only that side is given the quest. */
  readonly faction: "USEC" | "BEAR" | null;
  /** 0 when upstream names no level. */
  readonly minPlayerLevel: number;
  /** Loyalty levels it needs, by trader `normalizedName`. */
  readonly traderLevels: readonly { readonly trader: string; readonly level: number }[];
  /** Quests that come first. `active`: having it is enough, it need not be finished. */
  readonly after: readonly { readonly quest: string; readonly active: boolean }[];
  /**
   * The game holds the quest back for a reason upstream only publishes as an unnamed variable,
   * so nothing can say when it opens.
   */
  readonly hiddenGate: boolean;
  readonly builds: readonly QuestBuild[];
}

/** A kind of part a quest can ask for, and every snapshot part of that kind. */
export interface QuestPartType {
  readonly name: string;
  readonly partIds: readonly string[];
}

/** The guns the raw objectives of one task ask for, or the problem with the first bad one. */
export function questBuilds(
  objectives: unknown,
): { builds: QuestBuild[]; problem: null } | { builds: null; problem: string } {
  if (!Array.isArray(objectives)) return { builds: null, problem: "objectives is not an array" };
  const builds: QuestBuild[] = [];
  for (const [index, raw] of (objectives as unknown[]).entries()) {
    if ((raw as { type?: unknown } | null)?.type !== "buildWeapon") continue;
    const parsed = buildObjectiveSchema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      return {
        builds: null,
        problem: `objectives[${index}].${issue.path.join(".")}: ${issue.message}`,
      };
    }
    const { item, containsAll, containsCategory, buildAttributes } = parsed.data;
    builds.push({
      weaponId: item,
      limits: QUEST_STATS.flatMap((stat) => {
        const { value, compareMethod } = buildAttributes[stat];
        return value === 0 ? [] : [{ stat, compare: compareMethod, value }];
      }),
      parts: containsAll,
      partTypes: containsCategory,
    });
  }
  return { builds, problem: null };
}
