import type { HideoutCraft } from "@tarkov/data";
import { textSearch, fold } from "../text/search.js";
import { isEventStation, upgradeKey, type Upgrade } from "./book.js";
import { itemName, type HideoutView } from "./needs.js";
import { levelOf, type HideoutPlayer } from "./player.js";
import {
  isOpen,
  levelsLeft,
  missingItems,
  nextLevels,
  pathTo,
  upgradeState,
  type Scope,
  type UpgradeState,
} from "./upgrades.js";

/**
 * One thing in a list. `key` is unique within its group, and it is drawn by that, or by `slot` for
 * one that took over the row of another.
 */
export type Entry = { readonly key: string; readonly slot?: string } & (
  | { readonly kind: "upgrade"; readonly upgrade: Upgrade }
  | { readonly kind: "craft"; readonly craft: HideoutCraft }
  | { readonly kind: "item"; readonly item: string }
);

export interface ListGroup {
  /** The same whatever the player does, to key it by. */
  readonly id: string;
  readonly title: string;
  readonly note: string;
  readonly entries: readonly Entry[];
  /** How many there are, before {@link cutGroups} too. */
  readonly count: number;
}

export function group(id: string, title: string, entries: readonly Entry[], note = ""): ListGroup {
  return { id, title, note, entries, count: entries.length };
}

export const upgradeEntry = (upgrade: Upgrade): Entry => ({
  kind: "upgrade",
  key: upgrade.key,
  upgrade,
});

const withEntries = (groups: readonly ListGroup[]): ListGroup[] =>
  groups.filter(({ count }) => count > 0);

const sortedBy = <T>(all: readonly T[], rank: (one: T) => number): T[] =>
  all
    .map((one) => ({ one, at: rank(one) }))
    .sort((a, b) => a.at - b.at)
    .map(({ one }) => one);

/** The last level of every station that is finished. */
const finished = (player: HideoutPlayer): Upgrade[] =>
  player.book.data.stations.flatMap(({ slug, levels }) =>
    levelOf(player, slug) < levels.length
      ? []
      : (player.book.upgrades.get(`${slug} ${levels.length}`) ?? []),
  );

/**
 * The Upgrades list. Make the view from the counts as they were when the player last chose
 * something, and rows stay put while they tick items off.
 */
export function upgradeGroups(view: HideoutPlayer, scope: Scope): readonly ListGroup[] {
  const to = (upgrades: readonly Upgrade[]) => upgrades.map(upgradeEntry);
  if (typeof scope !== "string") {
    const path = pathTo(view, scope);
    return withEntries([
      group("now", "You can work on these now", to(path.filter((one) => isOpen(view, one)))),
      group("then", "Then, in this order", to(path.filter((one) => !isOpen(view, one)))),
    ]);
  }
  const next = nextLevels(view);
  const event = next.filter(({ station }) => isEventStation(station));
  const shown =
    scope === "all" ? levelsLeft(view) : next.filter(({ station }) => !isEventStation(station));
  const states = new Map(shown.map((one) => [one, upgradeState(view, one)]));
  const inState = (state: UpgradeState) => shown.filter((one) => states.get(one) === state);
  return withEntries([
    group("ready", "Ready to build", to(inState("ready"))),
    group(
      "missing",
      "Missing items",
      to(sortedBy(inState("missing"), (one) => missingItems(view, one).length / one.items.length)),
      "Each one counts your items as if you build it first.",
    ),
    group(
      "locked",
      scope === "all" ? "Locked behind other upgrades" : "Locked behind other stations",
      to(sortedBy(inState("locked"), (one) => pathTo(view, one).length)),
    ),
    group("event", "Only during the winter event", to(event)),
    group("finished", "Finished", to(finished(view))),
  ]);
}

/** The station's name and the level in a search for one upgrade: "vents 3", "vents level 3", "vents lvl 3". */
function askedLevel(query: string) {
  const [, name = "", level] = /^(.+?) ?(?:level|lvl|lv)? ?(\d+)$/.exec(fold(query)) ?? [];
  const search = textSearch(name);
  return search === null ? null : { search, level: Number(level) };
}

/**
 * What a search finds on the Upgrades view: stations at the level it asks for, or their next one
 * where it asks for none there is, and items.
 */
export function searchGroups(view: HideoutView, query: string): readonly ListGroup[] {
  const search = textSearch(query);
  if (search === null) return [];
  const { book, allNeeds, questNeeds } = view;
  const asked = askedLevel(query);
  const finds = (name: string) => search.holds(fold(name));
  const next = new Map([...finished(view), ...nextLevels(view)].map((one) => [one.station, one]));
  const items = new Set([...[...allNeeds.values()].map(({ item }) => item), ...questNeeds.keys()]);
  const named = [...items]
    .map((item) => ({ item, name: itemName(view, item) }))
    .filter(({ name }) => finds(name))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
  return withEntries([
    group(
      "stations",
      "Stations",
      book.data.stations.flatMap((station) => {
        const name = fold(station.name);
        const isAsked = asked !== null && asked.search.holds(name);
        const named = isAsked && book.upgrades.get(upgradeKey(station.slug, asked.level));
        const upgrade = named || ((isAsked || search.holds(name)) && next.get(station));
        return upgrade ? [upgradeEntry(upgrade)] : [];
      }),
    ),
    group(
      "items",
      "Items your hideout or quests need",
      named.map(({ item }) => ({ kind: "item", key: item, item })),
    ),
  ]);
}

/** What to say when a search on the Upgrades view finds nothing. */
export const nothingFound = (query: string): string =>
  `Nothing left to build needs “${query.trim()}”, and no station has that name.`;

/** How many rows to show before the player asks for all. */
export const ROW_LIMIT = 60;

/** The first `limit` rows of the groups, or all of them for `null`. */
export function cutGroups(
  groups: readonly ListGroup[],
  limit: number | null,
): { readonly groups: readonly ListGroup[]; readonly total: number; readonly isCut: boolean } {
  const total = groups.reduce((sum, { entries }) => sum + entries.length, 0);
  let room = limit ?? total;
  const shown = groups.map((one) => {
    const entries = one.entries.slice(0, room);
    room -= entries.length;
    return { ...one, entries };
  });
  return {
    groups: shown.filter(({ entries }) => entries.length > 0),
    total,
    isCut: total > (limit ?? total),
  };
}
