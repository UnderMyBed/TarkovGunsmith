import type { ItemAvailability, PlayerProfile, PriceGate } from "@tarkov/data";
import { formatRub } from "../build-price.js";
import type { QuestName } from "../quest-names.js";
import { traderLabel } from "../where-to-get.js";

type Unavailable = Extract<ItemAvailability, { available: false }>;

/** Where an available part is bought: "Flea", "Mechanic LL4 barter". */
export function sellerLine(a: Extract<ItemAvailability, { available: true }>): string {
  if (a.kind === "flea") return "Flea";
  const seller = `${traderLabel(a.traderNormalizedName)} LL${a.minLevel}`;
  return a.kind === "barter" ? `${seller} barter` : seller;
}

/** What a part the player cannot buy is waiting on, for the line under its name. */
export function needsLine(a: Unavailable, questName: QuestName): string {
  switch (a.reason) {
    case "trader-ll-required":
      return `Needs ${traderLabel(a.traderNormalizedName)} LL${a.minLevel}`;
    case "quest-required":
      return `Needs the quest ${questName(a.questNormalizedName) ?? "that opens it"}`;
    case "untracked-trader":
      return `Only from ${traderLabel(a.traderNormalizedName)}`;
    case "flea-level-required":
      return `Needs level ${a.minPlayerLevel} for the flea`;
    case "flea-locked":
      return "Only on the flea";
    case "flea-unlisted":
      return "None on the flea now";
    case "no-sources":
      return "Not sold";
  }
}

/** One line for an option: where to buy it and for how much, or what it is waiting on. */
export function buyLine(a: ItemAvailability | null, questName: QuestName): string {
  if (a === null) return "";
  if (!a.available) return needsLine(a, questName);
  const quest =
    a.kind !== "flea" && a.assumedQuest !== null
      ? ` after ${questName(a.assumedQuest) ?? "a quest"}`
      : "";
  const price = a.priceRUB === null ? "" : `, ${formatRub(a.priceRUB)}`;
  return `${sellerLine(a)}${quest}${price}`;
}

/** Why the player cannot buy `name`, as a sentence that says where they stand. */
export function cannotBuy(
  name: string,
  a: Unavailable,
  gate: PriceGate,
  questName: QuestName,
): string {
  switch (a.reason) {
    case "trader-ll-required": {
      const trader = traderLabel(a.traderNormalizedName);
      const has = gate?.traders[a.traderNormalizedName as keyof PlayerProfile["traders"]];
      const have = has === undefined ? "" : `, and you have LL${has}`;
      return `${name} needs ${trader} LL${a.minLevel}${have}.`;
    }
    case "quest-required":
      return `${name} needs the quest ${questName(a.questNormalizedName) ?? "that opens it"}.`;
    case "untracked-trader":
      return `Only ${traderLabel(a.traderNormalizedName)} sells ${name}, and your profile doesn't track that trader.`;
    case "flea-level-required":
      return `${name} needs level ${a.minPlayerLevel} for the flea market${gate === null ? "" : `, and you are level ${gate.level}`}.`;
    case "flea-locked":
      return `${name} is only on the flea market, and you haven't opened it.`;
    case "flea-unlisted":
      return `Nobody is selling ${name} on the flea market right now.`;
    case "no-sources":
      return `Nobody sells ${name}. You have to find it in raid.`;
  }
}
