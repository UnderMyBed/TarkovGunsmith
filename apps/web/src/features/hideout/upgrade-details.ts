import { STATION } from "@tarkov/data";
import { traderName, upgradeName, isEventStation, type Upgrade } from "./book.js";
import { cashLines, itemLine, type CashLine, type ItemLine } from "./item-line.js";
import { itemName, type HideoutView } from "./needs.js";
import { levelOf } from "./player.js";
import { before, isBuilt, pathTo, traderState, upgradeState, type Scope } from "./upgrades.js";
import type { UpgradeState } from "./upgrades.js";
import { duration } from "./words.js";

/** Something an upgrade needs besides items. */
export interface UpgradeNeed {
  readonly text: string;
  /** `check` is for what only the game knows. */
  readonly state: "met" | "missing" | "check";
  /** The upgrade to go to, for a station that isn't there yet. */
  readonly upgrade: Upgrade | null;
}

export const NEED_TEXT: Readonly<Record<UpgradeNeed["state"], string>> = {
  met: "You have it",
  missing: "Not yet",
  check: "Check in game",
};

export interface UpgradeDetails {
  readonly state: UpgradeState;
  /** "Yours is level 2 of 3". */
  readonly about: string;
  /** What a button does to the scope: aim for this one, or stop. */
  readonly aim: "start" | "stop" | null;
  /** The needs, items, money and time are only there for a level still to build. */
  readonly needs: readonly UpgradeNeed[];
  readonly items: readonly ItemLine[];
  readonly cash: readonly CashLine[];
  readonly time: string;
  readonly givesTitle: string;
  readonly gives: readonly string[];
  /** Upgrades of other stations still to build that need this one. */
  readonly helps: readonly Upgrade[];
}

/** What a station is for, where the game data has no bonus that says so. */
const USES: Readonly<Record<string, string>> = {
  "scav-case": "Send Scavs out for loot",
  gym: "Train Strength and Endurance",
  "hall-of-fame": "Display trophies and dogtags",
  "weapon-rack": "Store and display guns",
  "gear-rack": "Keep sets of gear ready",
  "shooting-range": "Try out your guns",
  illumination: "Better light",
  "cultist-circle": "Trade items for a random reward",
  [STATION.bitcoinFarm]: "Makes bitcoins from graphics cards",
};

function needsOf(view: HideoutView, upgrade: Upgrade): UpgradeNeed[] {
  const { station, data } = upgrade;
  const traders = { open: "met", level: "missing", quest: "missing", untracked: "check" } as const;
  return [
    ...before(view, upgrade)
      .filter((need) => need.station !== station || !isBuilt(view, need))
      .map((need): UpgradeNeed => {
        const isMet = isBuilt(view, need);
        return {
          text: upgradeName(need),
          state: isMet ? "met" : "missing",
          upgrade: isMet ? null : need,
        };
      }),
    ...data.traders.map((need) => ({
      text: `${traderName(view.book, need.trader)} LL${need.level}`,
      state: traders[traderState(view, need)],
      upgrade: null,
    })),
    ...data.skills.map(({ name, level }) => ({
      text: `${name} skill level ${level}`,
      state: "check" as const,
      upgrade: null,
    })),
  ];
}

function givesOf(view: HideoutView, { station, level, data, key }: Upgrade): string[] {
  const { book } = view;
  const crafts = book.data.crafts.filter(
    (craft) => craft.station === station.slug && craft.level === level,
  );
  const use = USES[station.slug];
  const gives = [
    ...(use === undefined ? [] : [use]),
    ...data.gives,
    ...(crafts.length > 2
      ? [`${crafts.length} crafts`]
      : crafts.map(({ makes }) => `A craft for ${itemName(view, makes.item)}`)),
  ];
  if (gives.length > 0) return gives;
  const opens = level < station.levels.length || book.leadsTo.has(key);
  return [opens ? "Only what it lets you build next" : "The game data doesn’t say"];
}

/** Everything the page says about one upgrade. */
export function upgradeDetails(view: HideoutView, upgrade: Upgrade, scope: Scope): UpgradeDetails {
  const { station, level, data, key, items } = upgrade;
  const state = upgradeState(view, upgrade);
  const isDone = state === "done";
  const mine = levelOf(view, station.slug);
  const aim = () => {
    if (isDone || isEventStation(station)) return null;
    if (scope === upgrade) return "stop";
    return pathTo(view, upgrade).length > 1 ? "start" : null;
  };
  const isCostly =
    station.slug === STATION.defectiveWall && level > 1 && level < station.levels.length;
  return {
    state,
    about: mine > 0 ? `Yours is level ${mine} of ${station.levels.length}` : "Not built yet",
    aim: aim(),
    needs: isDone ? [] : needsOf(view, upgrade),
    items: isDone ? [] : items.map((need) => itemLine(view, need)),
    cash: isDone ? [] : cashLines(view, upgrade),
    time: isDone
      ? ""
      : data.seconds > 0
        ? `Takes ${duration(data.seconds)} to build.`
        : "Builds at once.",
    givesTitle: isCostly
      ? `Until level ${station.levels.length} the wall costs you`
      : `What level ${level} gives you`,
    gives: givesOf(view, upgrade),
    helps: (view.book.leadsTo.get(key) ?? []).filter((other) => !isBuilt(view, other)),
  };
}
