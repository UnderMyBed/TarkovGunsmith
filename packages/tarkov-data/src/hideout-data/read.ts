import { z } from "zod";
import { namedItemSchema } from "../ammo-data/read.js";
import { craftSchema } from "../queries/crafts.js";

const count = z.number().int().positive();

const levelSchema = z.object({
  id: z.string(),
  level: count,
  constructionTime: z.number().int().nonnegative(),
  itemRequirements: z.array(
    z.object({
      id: z.string(),
      item: z.string(),
      count,
      attributes: z.object({ foundInRaid: z.boolean() }),
    }),
  ),
  stationLevelRequirements: z.array(z.object({ station: z.string(), level: count })),
  traderRequirements: z.array(
    z.object({
      requirementType: z.literal("level"),
      compareMethod: z.literal(">="),
      trader: z.string(),
      value: count,
    }),
  ),
  skillRequirements: z.array(z.object({ skill: z.string().min(1), level: count })),
  bonuses: z.array(
    z.object({
      type: z.string().min(1),
      value: z.number(),
      skill: z.string().min(1).optional(),
    }),
  ),
});
export type RawLevel = z.infer<typeof levelSchema>;

/** A station of the hideout document. */
export const stationRecordSchema = z.object({
  id: z.string(),
  normalizedName: z.string().min(1),
  imageLink: z.string().startsWith("https://"),
  levels: z.array(levelSchema).min(1),
});
export type RawStation = z.infer<typeof stationRecordSchema>;

export const hideoutCraftSchema = craftSchema.extend({
  duration: count,
  gameEditions: z.array(z.string()),
  requiredQuestItems: z.array(z.object({ item: z.string() })),
});

/** What is read of an item beside its offers, which `createOfferCollector` checks. */
export const hideoutItemSchema = namedItemSchema.extend({
  types: z.array(z.string()),
  wikiLink: z.string().nullish(),
  basePrice: z.number().nonnegative(),
  minLevelForFlea: z.number().int().nullable(),
  sellToTrader: z.array(z.object({ trader: z.string(), priceRUB: z.number() })),
});
