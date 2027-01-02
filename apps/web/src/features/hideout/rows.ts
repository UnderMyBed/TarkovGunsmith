import type { HideoutCraft } from "@tarkov/data";
import { listed, quoted } from "../text/words.js";
import { stationName, traderName, upgradeName, type Upgrade } from "./book.js";
import { craftState, craftSum, wantedFor } from "./crafts.js";
import { itemName, upgradeCost, type HideoutView, type Need } from "./needs.js";
import { have, levelOf, type HideoutPlayer } from "./player.js";
import {
  missingItems,
  missingLevels,
  missingTraders,
  traderState,
  upgradeState,
  type UpgradeState,
} from "./upgrades.js";
import { duration, rub, sentences, shortRub, times } from "./words.js";

export interface UpgradeRow {
  /** "level 3", or "" for a finished station. */
  readonly level: string;
  readonly state: UpgradeState;
  readonly text: string;
  /** "₽314,000", or "" when it costs nothing or prices aren't there. */
  readonly cost: string;
  /** Whether there is a cost, known or not. */
  readonly hasCost: boolean;
  /** What follows the cost: " to go", " + 1 to find". A phone leaves it out unless `isShort`. */
  readonly more: string;
  /** Whether `more` says what the cost leaves out. */
  readonly isShort: boolean;
  /** "Ready", "2 of 4", or "". */
  readonly progress: string;
}

/** What the page can't check of an upgrade: "Vitality 3". */
export const unchecked = (player: HideoutPlayer, { data }: Upgrade): string[] => [
  ...data.skills.map(({ name, level }) => `${name} ${level}`),
  ...data.traders
    .filter((need) => traderState(player, need) === "untracked")
    .map(({ trader, level }) => `${traderName(player.book, trader)} LL${level}`),
];

function upgradeText(view: HideoutView, upgrade: Upgrade, state: UpgradeState): string {
  const { station, data, items } = upgrade;
  if (state === "done") {
    return `Level ${levelOf(view, station.slug)} of ${station.levels.length}`;
  }
  if (state === "locked") {
    const needs = [
      ...missingLevels(view, upgrade).map(upgradeName),
      ...missingTraders(view, upgrade).map(
        ({ trader, level }) => `${traderName(view.book, trader)} LL${level}`,
      ),
    ];
    return `Needs ${listed(needs, 4)}`;
  }
  const checks = unchecked(view, upgrade);
  const check = checks.length === 0 ? "" : `Check you have ${checks.join(", ")}`;
  if (state === "ready") {
    return sentences(
      items.length > 0 ? "You have every item" : "Needs no items",
      data.seconds > 0 ? `Takes ${duration(data.seconds)}` : "No build time",
      check,
    );
  }
  const missing = missingItems(view, upgrade).map(
    (need) => itemName(view, need.item) + times(need.count - have(view, need)),
  );
  return sentences(`Missing ${listed(missing, check === "" ? 3 : 2)}`, check);
}

export function upgradeRow(view: HideoutView, upgrade: Upgrade): UpgradeRow {
  const state = upgradeState(view, upgrade);
  const text = upgradeText(view, upgrade, state);
  if (state === "done") {
    return {
      level: "",
      state,
      text,
      cost: "",
      hasCost: false,
      more: "",
      isShort: false,
      progress: "",
    };
  }
  const { priceRUB, toFind, unpriced } = upgradeCost(view, upgrade);
  const cost = view.prices === null || priceRUB === 0 ? "" : shortRub(priceRUB);
  const out = [
    ...(toFind > 0 ? [`${toFind} to find`] : []),
    ...(unpriced > 0 && view.prices !== null ? [`${unpriced} with no price`] : []),
  ].join(" + ");
  const asked = upgrade.items.length;
  const held = asked - missingItems(view, upgrade).length;
  return {
    level: `level ${upgrade.level}`,
    state,
    text,
    cost,
    hasCost: priceRUB > 0 || unpriced > 0,
    more: out === "" ? (cost === "" ? "" : " to go") : (cost === "" ? "" : " + ") + out,
    isShort: out !== "",
    progress: state === "ready" ? "Ready" : asked > 0 ? `${held} of ${asked}` : "",
  };
}

/** What a craft makes: "Bundle of wires ×8". */
export const craftName = (view: HideoutView, { makes }: HideoutCraft): string =>
  itemName(view, makes.item) + times(makes.count);

export interface CraftRow {
  readonly name: string;
  readonly text: string;
  readonly isLocked: boolean;
  readonly time: string;
  /** "+₽154,178", "−₽34,716", "No flea price", or "" when there is none to show. */
  readonly profit: string;
  readonly tone: "profit" | "loss" | "none";
}

/** `isWanted`: it is listed for what it makes, so the row says what needs that. */
export function craftRow(view: HideoutView, craft: HideoutCraft, isWanted: boolean): CraftRow {
  const station = stationName(view.book, craft.station);
  const state = craftState(view, craft);
  const sum = craftSum(view, craft);
  const need = view.nextNeeds.get(craft.makes.item);
  const names = (parts: typeof sum.parts) =>
    listed(
      parts.map(({ part }) => itemName(view, part.item)),
      2,
    );
  const text = () => {
    if (state === "level") return `Needs ${station} ${craft.level}`;
    if (state === "questItem") return `${station}. Needs a quest item`;
    if (state === "quest") {
      const quest = craft.quest ?? "";
      return `${station}. Finish ${quoted(view.book.data.quests[quest] ?? quest)} first`;
    }
    if (isWanted) return sentences(station, wantedFor(view, craft.makes.item));
    if (need !== undefined && need.have < need.count) {
      return `${station}. You need ${need.count - need.have} more`;
    }
    if (sum.unbuyable.length > 0) return `${station}. You can’t buy ${names(sum.unbuyable)}`;
    return sum.unpriced.length > 0 && view.prices !== null
      ? `${station}. No price for ${names(sum.unpriced)}`
      : station;
  };
  // What a trader pays would make a loss of a craft that the market may pay well for.
  const lacksPrice = sum.lacksFleaPrice && sum.unbuyable.length === 0 && sum.unpriced.length === 0;
  const profit = sum.profitRUB === null || lacksPrice ? null : Math.round(sum.profitRUB);
  const noProfit = lacksPrice ? "No flea price" : "";
  return {
    name: craftName(view, craft),
    text: text(),
    isLocked: state !== "ready",
    time: duration(craft.seconds),
    profit: profit === null ? noProfit : (profit > 0 ? "+" : "") + rub(profit),
    tone: profit === null ? "none" : profit > 0 ? "profit" : "loss",
  };
}

/** What every upgrade left needs of an item, those found in raid apart. */
export const needsOfItem = ({ allNeeds }: HideoutView, item: string): readonly Need[] =>
  [...allNeeds.values()].filter((need) => need.item === item);

export interface ItemRow {
  readonly name: string;
  /** The upgrades and quests that need it. */
  readonly text: string;
  /** "13/46", or "" when only a quest needs it. */
  readonly progress: string;
}

export function itemRow(view: HideoutView, item: string): ItemRow {
  const needs = needsOfItem(view, item);
  const upgrades = [...new Set(needs.flatMap((need) => need.upgrades))];
  const quests = view.questNeeds.get(item)?.quests ?? [];
  const total = (of: "have" | "count") => needs.reduce((sum, need) => sum + need[of], 0);
  return {
    name: itemName(view, item),
    text: [listed(upgrades.map(upgradeName), 3), ...quests.map(({ name }) => quoted(name))]
      .filter(Boolean)
      .join(", "),
    progress: needs.length === 0 ? "" : `${total("have")}/${total("count")}`,
  };
}
