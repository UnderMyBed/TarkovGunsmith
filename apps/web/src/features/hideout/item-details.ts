import type { HideoutCraft } from "@tarkov/data";
import { stationName, type Upgrade } from "./book.js";
import { craftState } from "./crafts.js";
import { itemLine, type ItemLine } from "./item-line.js";
import { itemName, needsOf, type HideoutView, type Need } from "./needs.js";
import { levelOf } from "./player.js";
import { fleaPrice, purchase } from "./prices.js";
import type { QuestNeed } from "./quest-needs.js";
import { needsOfItem } from "./rows.js";
import { upgradeState } from "./upgrades.js";
import { fleaLevelNeeded, whereToGet } from "./where.js";
import { duration, rub } from "./words.js";

export interface ItemDetails {
  readonly name: string;
  /** "Flea, ₽35,000 each", "Only found in raid counts". */
  readonly about: string;
  /** How many the player has and needs, those found in raid apart. */
  readonly lines: readonly ItemLine[];
  /** What upgrades outside the chosen ones need on top, or "". */
  readonly more: string;
  /** Every upgrade left that needs it, the ones to work on now first. */
  readonly upgrades: readonly { readonly upgrade: Upgrade; readonly text: string }[];
  readonly quests: QuestNeed["quests"];
  readonly crafts: readonly {
    readonly craft: HideoutCraft;
    readonly name: string;
    readonly text: string;
  }[];
  /** Empty when there is no page for it. */
  readonly wiki: string;
}

function about(view: HideoutView, item: string, needs: readonly Need[]): string {
  const isAsked = needs.length > 0 || view.questNeeds.has(item);
  if (isAsked && needs.every((need) => need.foundInRaid)) return "Only found in raid counts";
  const found = purchase(view, item);
  if (found.state === "priced") return `${found.seller}, ${rub(found.priceRUB)} each`;
  const level = found.state === "none" ? fleaLevelNeeded(view, item) : null;
  if (level === null) return whereToGet(view, item);
  const price = fleaPrice(view, item);
  return `On the flea from level ${level}${typeof price === "number" ? `, ${rub(price)} each` : ""}`;
}

function craftText(view: HideoutView, craft: HideoutCraft): string {
  const state = craftState(view, craft);
  if (state === "ready") return `${duration(craft.seconds)}, ready to start`;
  if (state !== "level") return state === "quest" ? "Needs a quest" : "Needs a quest item";
  const level = levelOf(view, craft.station);
  return level === 0 ? "Yours isn’t built" : `Yours is level ${level}`;
}

/**
 * Everything the page says about one item. `chosen` are the upgrades its tile was worked out for,
 * or `null` when it was come to some other way.
 */
export function itemDetails(
  view: HideoutView,
  item: string,
  chosen: readonly Upgrade[] | null = null,
): ItemDetails {
  const raidFirst = (needs: readonly Need[]) =>
    [...needs].sort((a, b) => Number(b.foundInRaid) - Number(a.foundInRaid));
  const all = raidFirst(needsOfItem(view, item));
  const within = [...needsOf(view, chosen ?? []).values()].filter((need) => need.item === item);
  const shown = within.length > 0 ? raidFirst(within) : all;
  const total = (needs: readonly Need[]) => needs.reduce((sum, { count }) => sum + count, 0);
  const rest = total(all) - total(shown);
  const upgrades = all
    .flatMap(({ key, foundInRaid, upgrades: users }) =>
      users.map((upgrade) => ({
        upgrade,
        isLocked: upgradeState(view, upgrade) === "locked",
        text:
          `×${upgrade.items.find((one) => one.key === key)?.count ?? 0}` +
          (foundInRaid ? " found in raid" : ""),
      })),
    )
    .sort((a, b) => Number(a.isLocked) - Number(b.isLocked) || a.upgrade.level - b.upgrade.level);
  return {
    name: itemName(view, item),
    about: about(view, item, shown),
    lines: shown.map((need) => ({
      ...itemLine(view, need),
      name: need.foundInRaid ? "Found in raid" : shown.length > 1 ? "Any others" : "You have",
      note: need.foundInRaid ? "Crafted ones count, bought ones don’t" : "Bought, found or crafted",
    })),
    more: rest > 0 ? `${rest} more for upgrades after these.` : "",
    upgrades: upgrades.map(({ upgrade, text }) => ({ upgrade, text })),
    quests: view.questNeeds.get(item)?.quests ?? [],
    crafts: (view.book.makers.get(item) ?? []).map((craft) => ({
      craft,
      name: `${stationName(view.book, craft.station)} ${craft.level}`,
      text: craftText(view, craft),
    })),
    wiki: view.book.data.items[item]?.wiki ?? "",
  };
}
