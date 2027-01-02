import { itemKey, type HideoutCraft } from "@tarkov/data";
import { traderName, upgradeName, type Upgrade } from "../hideout/book.js";
import { craftState } from "../hideout/crafts.js";
import { upgradeGroups } from "../hideout/groups.js";
import { itemName, type HideoutView } from "../hideout/needs.js";
import { have, held } from "../hideout/player.js";
import { moneyText } from "../hideout/prices.js";
import { craftName, unchecked, upgradeRow } from "../hideout/rows.js";
import { itemTiles } from "../hideout/tiles.js";
import {
  levelsLeft,
  missingItems,
  missingLevels,
  missingTraders,
  scopeUpgrades,
} from "../hideout/upgrades.js";
import { sentences, times } from "../hideout/words.js";
import { listed } from "../text/words.js";

const READY_LIMIT = 4;
const CRAFT_LIMIT = 3;
const MISSING_LIMIT = 5;

interface SummaryRow {
  readonly name: string;
  readonly text: string;
  /** "2h 4m" or "2 of 4". */
  readonly aside: string;
}

export interface UpgradeLine extends SummaryRow {
  readonly upgrade: Upgrade;
}

export interface CraftLine extends SummaryRow {
  readonly craft: HideoutCraft;
}

export interface HideoutSummary {
  readonly ready: readonly UpgradeLine[];
  /** For items found in raid that the player still needs. */
  readonly crafts: readonly CraftLine[];
  readonly missing: readonly UpgradeLine[];
  /** How many more there are, or "". */
  readonly rest: string;
  /** What to say when no upgrade can be worked on, or "". */
  readonly note: string;
}

/** "45m", "2h 4m", "1d 1h", or "" for no time. */
export function shortTime(seconds: number): string {
  if (seconds <= 0) return "";
  const minutes = Math.max(1, Math.round(seconds / 60));
  const pair = (big: number, unit: string, small: number, smallUnit: string) =>
    `${big}${unit}${small === 0 ? "" : ` ${small}${smallUnit}`}`;
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return pair(Math.floor(minutes / 60), "h", minutes % 60, "m");
  const hours = Math.round(minutes / 60);
  return pair(Math.floor(hours / 24), "d", hours % 24, "h");
}

/** " ×8", which stays on the line of the word before it. */
const tiedTimes = (count: number): string => times(count).replace(" ", "\u00a0");

/** "A, B, C and 2 more". */
const firstThree = (names: readonly string[]): string =>
  names.slice(0, 3).join(", ") + (names.length > 3 ? ` and ${names.length - 3} more` : "");

function readyText(view: HideoutView, upgrade: Upgrade): string {
  const { items, data } = upgrade;
  const cash = data.cash.map(({ item, count }) => moneyText(view, item, count));
  // With no level set every trader counts as unlocked, which is not to say the player has them.
  const traders =
    view.gate === null
      ? data.traders.map(({ trader, level }) => `${traderName(view.book, trader)} LL${level}`)
      : [];
  const checks = [...unchecked(view, upgrade), ...traders];
  if (items.length > 0 && cash.length === 0 && checks.length === 0) {
    return "You have everything for it";
  }
  return sentences(
    items.length > 0 ? "You have every item" : "Needs no items",
    cash.length > 0 ? `Costs ${listed(cash)}` : "",
    checks.length > 0 ? `Check you have ${listed(checks)}` : "",
  );
}

const readyLine = (view: HideoutView, upgrade: Upgrade): UpgradeLine => ({
  upgrade,
  name: upgradeName(upgrade),
  text: readyText(view, upgrade),
  aside: shortTime(upgrade.data.seconds),
});

const missingLine = (view: HideoutView, upgrade: Upgrade): UpgradeLine => ({
  upgrade,
  name: upgradeName(upgrade),
  text: firstThree(
    missingItems(view, upgrade).map(
      (need) => itemName(view, need.item) + tiedTimes(need.count - have(view, need)),
    ),
  ),
  aside: upgradeRow(view, upgrade).progress,
});

/** What the player's counts lack of a craft's parts and tools, however they got them. */
const missingParts = (view: HideoutView, { parts }: HideoutCraft): string[] =>
  parts
    .filter(
      ({ item, count }) =>
        held(view, itemKey(item, false)) + held(view, itemKey(item, true)) < count,
    )
    .map(({ item }) => itemName(view, item));

/** The quickest craft that can be started now for each item, those for upgrades first. */
function craftLines(view: HideoutView): CraftLine[] {
  const forUpgrades = itemTiles(view, scopeUpgrades(view, "next")).find.map(({ need }) => need);
  const items = new Set([...forUpgrades.map(({ item }) => item), ...view.questNeeds.keys()]);
  return [...items].flatMap((item) => {
    const [craft] = (view.book.makers.get(item) ?? [])
      .filter((one) => craftState(view, one) === "ready")
      .sort((a, b) => a.seconds - b.seconds);
    if (craft === undefined) return [];
    const wantedBy = [
      ...(forUpgrades.find((need) => need.item === item)?.upgrades ?? []).map(upgradeName),
      ...(view.questNeeds.get(item)?.quests ?? []).map(({ name }) => name),
    ];
    const lacks = missingParts(view, craft);
    return [
      {
        craft,
        name: craftName(view, craft),
        text: sentences(
          `For ${listed(wantedBy, 2)}`,
          lacks.length === 0 ? "You have the parts" : `Needs ${firstThree(lacks)}`,
        ),
        aside: shortTime(craft.seconds),
      },
    ];
  });
}

/** "And 5 more you can work on. 14 wait for other stations." */
function restText(view: HideoutView, more: number, locked: readonly Upgrade[]): string {
  const waitsFor = [
    ...(locked.some((one) => missingLevels(view, one).length > 0) ? ["other stations"] : []),
    ...(locked.some((one) => missingTraders(view, one).length > 0) ? ["traders"] : []),
  ];
  const parts = [
    ...(more > 0 ? [`And ${more} more you can work on.`] : []),
    ...(locked.length > 0
      ? [`${locked.length} wait${locked.length === 1 ? "s" : ""} for ${waitsFor.join(" or ")}.`]
      : []),
  ];
  return parts.join(" ");
}

/** The levels, lowest first per trader, that the next upgrades wait for. */
function waitText(view: HideoutView, locked: readonly Upgrade[]): string {
  const traders = new Map<string, number>();
  for (const { trader, level } of locked.flatMap((one) => missingTraders(view, one))) {
    traders.set(trader, Math.min(level, traders.get(trader) ?? level));
  }
  const names = [...traders].map(([slug, level]) => `${traderName(view.book, slug)} LL${level}`);
  const stations = new Set(locked.flatMap((one) => missingLevels(view, one)).map(upgradeName));
  const needs = names.length > 0 ? names : [...stations];
  return `Nothing to build right now. What’s left waits for ${listed(needs, 4)}.`;
}

/** What Home says of the player's hideout. The event's station counts towards nothing. */
export function hideoutSummary(view: HideoutView): HideoutSummary {
  const groups = upgradeGroups(view, "next");
  const inGroup = (id: string) =>
    (groups.find((one) => one.id === id)?.entries ?? []).flatMap((entry) =>
      entry.kind === "upgrade" ? [entry.upgrade] : [],
    );
  const [ready, missing, locked] = [inGroup("ready"), inGroup("missing"), inGroup("locked")];
  const isStuck = ready.length + missing.length === 0;
  const more =
    Math.max(0, ready.length - READY_LIMIT) + Math.max(0, missing.length - MISSING_LIMIT);
  const note = () => {
    if (levelsLeft(view).length === 0) return "Everything is built.";
    return isStuck ? waitText(view, locked) : "";
  };
  return {
    ready: ready.slice(0, READY_LIMIT).map((one) => readyLine(view, one)),
    crafts: craftLines(view).slice(0, CRAFT_LIMIT),
    missing: missing.slice(0, MISSING_LIMIT).map((one) => missingLine(view, one)),
    rest: isStuck ? "" : restText(view, more, locked),
    note: note(),
  };
}
