import { traderOfferGate, type TraderOfferGate } from "@tarkov/data";
import { isEventStation, upgradeKey, type ItemCount, type Upgrade } from "./book.js";
import { have, levelOf, type HideoutPlayer } from "./player.js";

/** `locked` waits for another level or a trader; `missing` only for items. */
export type UpgradeState = "done" | "locked" | "missing" | "ready";

/**
 * What the page is asked about: the upgrades the player can work on next, everything left, or the
 * way to one upgrade.
 */
export type Scope = "next" | "all" | Upgrade;

/** What an upgrade needs built first: the level before it, then the other stations'. */
export function before({ book }: Pick<HideoutPlayer, "book">, upgrade: Upgrade): Upgrade[] {
  const { station, level, data } = upgrade;
  return [
    upgradeKey(station.slug, level - 1),
    ...data.stations.map((need) => upgradeKey(need.station, need.level)),
  ].flatMap((key) => book.upgrades.get(key) ?? []);
}

export const isBuilt = (player: HideoutPlayer, { station, level }: Upgrade): boolean =>
  levelOf(player, station.slug) >= level;

/** The levels an upgrade waits for. */
export const missingLevels = (player: HideoutPlayer, upgrade: Upgrade): Upgrade[] =>
  before(player, upgrade).filter((need) => !isBuilt(player, need));

/** Where the player stands with a trader an upgrade needs at a level. */
export const traderState = (
  { gate }: Pick<HideoutPlayer, "gate">,
  { trader, level }: Upgrade["data"]["traders"][number],
): TraderOfferGate["state"] =>
  traderOfferGate({ traderNormalizedName: trader, minLevel: level, quest: null }, gate).state;

/** The traders whose level is too low for an upgrade. */
export const missingTraders = (
  player: HideoutPlayer,
  { data }: Upgrade,
): Upgrade["data"]["traders"] =>
  data.traders.filter((need) => traderState(player, need) === "level");

/** The items the player is short of for an upgrade, as if it is built first. */
export const missingItems = (player: HideoutPlayer, { items }: Upgrade): ItemCount[] =>
  items.filter((need) => have(player, need) < need.count);

/** Whether only items, and what the page can't check, keep an upgrade from being built. */
export const isOpen = (player: HideoutPlayer, upgrade: Upgrade): boolean =>
  !isBuilt(player, upgrade) &&
  missingLevels(player, upgrade).length === 0 &&
  missingTraders(player, upgrade).length === 0;

export function upgradeState(player: HideoutPlayer, upgrade: Upgrade): UpgradeState {
  if (isBuilt(player, upgrade)) return "done";
  if (!isOpen(player, upgrade)) return "locked";
  return missingItems(player, upgrade).length > 0 ? "missing" : "ready";
}

/** The next level of every station that isn't finished. */
export const nextLevels = (player: HideoutPlayer): Upgrade[] =>
  player.book.data.stations.flatMap(
    ({ slug }) => player.book.upgrades.get(upgradeKey(slug, levelOf(player, slug) + 1)) ?? [],
  );

/** Every level still to build. The event's are left out. */
export const levelsLeft = (player: HideoutPlayer): Upgrade[] =>
  [...player.book.upgrades.values()].filter(
    (upgrade) => !isBuilt(player, upgrade) && !isEventStation(upgrade.station),
  );

/** Every level still to build for `goal`, itself last, each after all that it needs. */
export function pathTo(player: HideoutPlayer, goal: Upgrade): Upgrade[] {
  const path: Upgrade[] = [];
  const seen = new Set<Upgrade>();
  const visit = (upgrade: Upgrade) => {
    if (seen.has(upgrade) || isBuilt(player, upgrade)) return;
    seen.add(upgrade);
    before(player, upgrade).forEach(visit);
    path.push(upgrade);
  };
  visit(goal);
  return path;
}

/** The least time until `goal` is built, building everything as soon as it can be. */
export function buildSeconds(player: HideoutPlayer, goal: Upgrade): number {
  const done = new Map<Upgrade, number>();
  for (const upgrade of pathTo(player, goal)) {
    const start = Math.max(0, ...before(player, upgrade).map((need) => done.get(need) ?? 0));
    done.set(upgrade, start + upgrade.data.seconds);
  }
  return done.get(goal) ?? 0;
}

/** The scope kept as `value`: "next", "all" or an upgrade's key. One that is built is "next". */
export function scopeOf(player: HideoutPlayer, value: string): Scope {
  if (value === "all") return "all";
  const goal = player.book.upgrades.get(value);
  return goal === undefined || isBuilt(player, goal) || isEventStation(goal.station)
    ? "next"
    : goal;
}

export const scopeValue = (scope: Scope): string => (typeof scope === "string" ? scope : scope.key);

/** The upgrades a scope is about. */
export function scopeUpgrades(player: HideoutPlayer, scope: Scope): Upgrade[] {
  if (scope === "all") return levelsLeft(player);
  if (scope !== "next") return pathTo(player, scope);
  return nextLevels(player).filter(
    (upgrade) => !isEventStation(upgrade.station) && isOpen(player, upgrade),
  );
}
