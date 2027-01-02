import { readyMaker } from "../hideout/crafts.js";
import { upgradeName } from "../hideout/book.js";
import type { HideoutView } from "../hideout/needs.js";
import { itemTiles } from "../hideout/tiles.js";
import { scopeUpgrades } from "../hideout/upgrades.js";
import { sentences } from "../hideout/words.js";
import { keepTiles } from "../quests/raid.js";
import type { QuestView } from "../quests/view.js";
import { listed } from "../text/words.js";

/** One item to keep when it is found in raid, for everything that needs it. */
export interface KeepRow {
  readonly key: string;
  /** To picture it by. */
  readonly item: string | null;
  readonly name: string;
  /** "Semiconductor Crisis and Vents 3. You can craft it". */
  readonly text: string;
  readonly count: number;
  /** Slug of the first quest it is for. */
  readonly quest: string | null;
  /** Key of the first upgrade it is for. */
  readonly upgrade: string | null;
}

/** A quest tile's "×1,200" as a number. It leaves out a count of one. */
const countOf = (text: string): number => Number(text.replace(/\D/g, "") || 1);

/** What to keep for the player's quests, then for the upgrades they can work on next. */
export function keepRows(
  quests: QuestView | null,
  hideout: HideoutView | null,
): readonly KeepRow[] {
  const found = hideout === null ? [] : itemTiles(hideout, scopeUpgrades(hideout, "next")).find;
  const forHideout = new Map(found.map((tile) => [tile.need.item, tile]));
  const textOf = (item: string | null, needs: readonly string[]) =>
    sentences(
      listed(needs, 2),
      item !== null && hideout !== null && readyMaker(hideout, item) !== null
        ? "You can craft it"
        : "",
    );

  const ofQuests = (quests === null ? [] : keepTiles(quests)).map((tile): KeepRow => {
    // Only a tile for one exact item is kept under that item's id.
    const item = tile.key === tile.item ? tile.item : null;
    const need = item === null ? undefined : forHideout.get(item)?.need;
    if (item !== null) forHideout.delete(item);
    const names = tile.quests.map(({ name }) => name);
    return {
      key: `quest ${tile.key}`,
      item: tile.item,
      name: tile.name,
      text: textOf(item, [...names, ...(need?.upgrades ?? []).map(upgradeName)]),
      count: countOf(tile.countText) + (need === undefined ? 0 : need.count - need.have),
      quest: tile.quests[0]?.slug ?? null,
      upgrade: need?.upgrades[0]?.key ?? null,
    };
  });
  const ofHideout = [...forHideout.values()].map(({ need, name }): KeepRow => ({
    key: `hideout ${need.key}`,
    item: need.item,
    name,
    text: textOf(need.item, need.upgrades.map(upgradeName)),
    count: need.count - need.have,
    quest: null,
    upgrade: need.upgrades[0]?.key ?? null,
  }));
  return [...ofQuests, ...ofHideout];
}

/** What the rows are for, and which ones count. */
export function keepNote(rows: readonly KeepRow[]): string {
  const needs = [
    ...(rows.some(({ quest }) => quest !== null) ? ["quests"] : []),
    ...(rows.some(({ upgrade }) => upgrade !== null) ? ["next hideout upgrades"] : []),
  ];
  return `For your ${listed(needs)}. Bought ones don’t count. Crafted ones do.`;
}
