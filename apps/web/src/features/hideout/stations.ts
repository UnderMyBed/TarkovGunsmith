import { stationLevel, type HideoutStation } from "@tarkov/data";
import { plural } from "../text/words.js";
import { upgradeName, type Upgrade } from "./book.js";
import { levelOf, type HideoutPlayer } from "./player.js";
import { buildSeconds, isOpen, levelsLeft, pathTo, scopeUpgrades } from "./upgrades.js";
import { unchecked } from "./rows.js";
import { duration } from "./words.js";

/** The levels a player can say a station is at, lowest first. Nobody is without the stash. */
export function levelChoices(station: HideoutStation): readonly number[] {
  const first = stationLevel(station, {});
  return Array.from({ length: station.levels.length + 1 - first }, (_, i) => i + first);
}

/** "Level 2 of 4", "Finished" or "Not built". */
export function levelText(player: HideoutPlayer, { slug, levels }: HideoutStation): string {
  const level = levelOf(player, slug);
  if (level === 0) return "Not built";
  return level >= levels.length ? "Finished" : `Level ${level} of ${levels.length}`;
}

/** How many upgrades the two fixed scopes hold. */
export const scopeCounts = (player: HideoutPlayer): { next: number; all: number } => ({
  next: scopeUpgrades(player, "next").length,
  all: levelsLeft(player).length,
});

/** Every upgrade to aim for, as "Bitcoin Farm 3, 11 upgrades". `value` is for `scopeOf`. */
export const goalChoices = (player: HideoutPlayer): readonly { value: string; label: string }[] =>
  levelsLeft(player).map((upgrade) => ({
    value: upgrade.key,
    label: `${upgradeName(upgrade)}, ${plural(pathTo(player, upgrade).length, "upgrade")}`,
  }));

/** How far away a goal is, in a sentence or two. */
export function wayText(player: HideoutPlayer, goal: Upgrade): string {
  const path = pathTo(player, goal);
  const open = path.filter((upgrade) => isOpen(player, upgrade));
  const now = () => {
    if (open.length === 0) return "none of them";
    if (open.length < path.length) return String(open.length);
    return path.length === 1 ? "it" : "all of them";
  };
  const isSure = open.every((upgrade) => unchecked(player, upgrade).length === 0);
  const seconds = buildSeconds(player, goal);
  return (
    `${upgradeName(goal)} takes ${plural(path.length, "upgrade")}, and you can work on ` +
    `${now()} now${isSure ? "" : ", if your skills allow"}. ` +
    (seconds === 0
      ? "There is no build time."
      : `Build time alone is at least ${duration(seconds)}.`)
  );
}
