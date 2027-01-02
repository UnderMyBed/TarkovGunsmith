import type { AmmoData, PriceGate } from "@tarkov/data";
import { roundAccess } from "../ammo/access.js";
import { armorPreset, targetOf } from "../ammo/armor.js";
import { evaluateRounds, hitUnit, type AmmoRow } from "../ammo/evaluate.js";
import { hitsText } from "../ammo/ammo-text.js";
import { bestBuy } from "../ammo/recommend.js";
import { byKill, bySourceThenId, hitsOf } from "../ammo/sort.js";

/**
 * The best round the player can buy now for each caliber, fewest hits first, against the class 4
 * armor the Ammo page opens on. A caliber is left out when none of what it has to buy kills within
 * the hits the page counts.
 */
export function bestRounds(
  data: AmmoData,
  gate: PriceGate,
  calibers?: ReadonlySet<string>,
): AmmoRow[] {
  const armor = armorPreset(4, data);
  if (armor === null) return [];
  // Only these can win, and working out what a round does is the slow part.
  const buyable = data.rounds.filter(
    (round) =>
      calibers?.has(round.caliber) !== false && roundAccess(round, gate).status === "buyable",
  );
  const byCaliber = new Map<string, AmmoRow[]>();
  for (const row of evaluateRounds(buyable, targetOf(armor, data, 1), gate)) {
    const rows = byCaliber.get(row.round.caliber);
    if (rows === undefined) byCaliber.set(row.round.caliber, [row]);
    else rows.push(row);
  }
  return [...byCaliber.values()]
    .flatMap((rows) => bestBuy(rows) ?? [])
    .filter((row) => Number.isFinite(hitsOf(row)))
    .sort((a, b) => byKill(a, b) || bySourceThenId(a, b));
}

/** The {@link bestRounds} of the `most` calibers that the most guns fire. */
export function commonRounds(data: AmmoData, gate: PriceGate, most: number): AmmoRow[] {
  const guns = new Map<string, number>();
  for (const { caliber } of data.guns) guns.set(caliber, (guns.get(caliber) ?? 0) + 1);
  const rows = bestRounds(data, gate);
  const shown = new Set(
    rows
      .map(({ round }) => round.caliber)
      .sort((a, b) => (guns.get(b) ?? 0) - (guns.get(a) ?? 0))
      .slice(0, most),
  );
  return rows.filter(({ round }) => shown.has(round.caliber));
}

/** "10 hits to kill", or "1 shell to kill". */
export function killText(row: AmmoRow): string {
  return `${hitsText(row)} ${hitUnit(row.round, row.kill?.hitsToKill ?? null)} to kill`;
}
