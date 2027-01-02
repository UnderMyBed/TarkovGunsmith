import { compareText, type HideoutCraft } from "@tarkov/data";
import { fold, isSearch, textSearch } from "../text/search.js";
import { craftState, craftSum, wantedFor } from "./crafts.js";
import { group, type Entry, type ListGroup } from "./groups.js";
import { itemName, type HideoutView } from "./needs.js";

/** What the player asks the Crafts view for. */
export interface CraftChoice {
  /** How long they will be away. */
  readonly seconds: number;
  /** A station's slug, or `null` for all. */
  readonly station: string | null;
  readonly query: string;
}

export const AWAY: readonly { readonly seconds: number; readonly label: string }[] = [
  { seconds: 3_600, label: "1 hour" },
  { seconds: 10_800, label: "3 hours" },
  { seconds: 28_800, label: "8 hours" },
  { seconds: 86_400, label: "A day" },
];

/** The time away to choose so that a craft shows among those that can be done by then. */
export const awayFor = ({ seconds }: HideoutCraft, chosen: number): number =>
  Math.max(chosen, seconds > 28_800 ? 86_400 : 28_800);

/** The stations that have crafts, in the page's order. */
export function craftStations({ book }: HideoutView): readonly { slug: string; name: string }[] {
  const used = new Set(book.data.crafts.map(({ station }) => station));
  return book.data.stations.filter(({ slug }) => used.has(slug));
}

/** How many crafts to show before the player asks for all, unless they search. */
export const CRAFT_LIMIT = 24;

/**
 * The Crafts list, most profit first. Those whose flea price isn't known come after the others,
 * and then those with no profit to show, by station, so that without prices the order is still the same each time.
 */
export function craftGroups(view: HideoutView, choice: CraftChoice): readonly ListGroup[] {
  const { book } = view;
  const search = textSearch(choice.query);
  if (isSearch(choice.query) && search === null) return [];
  const finds = ({ makes, parts }: HideoutCraft) =>
    search === null ||
    [makes, ...parts].some(({ item }) => search.holds(fold(itemName(view, item))));
  const crafts = book.data.crafts.filter(
    (craft) => (choice.station === null || craft.station === choice.station) && finds(craft),
  );
  const sums = new Map(crafts.map((craft) => [craft, craftSum(view, craft)]));
  const states = new Map(crafts.map((craft) => [craft, craftState(view, craft)]));
  const profit = (craft: HideoutCraft) => sums.get(craft)?.profitRUB ?? null;
  /** What a trader pays says little of an item whose flea price isn't known. */
  const isSure = (craft: HideoutCraft) =>
    profit(craft) !== null && sums.get(craft)?.lacksFleaPrice === false;
  const rank = ({ station }: HideoutCraft) => book.rank.get(station) ?? book.rank.size;
  const byStation = (a: HideoutCraft, b: HideoutCraft) => rank(a) - rank(b);
  const byProfit = (a: HideoutCraft, b: HideoutCraft) =>
    Number(isSure(b)) - Number(isSure(a)) ||
    (profit(b) ?? -Number.MAX_VALUE) - (profit(a) ?? -Number.MAX_VALUE) ||
    byStation(a, b) ||
    a.level - b.level ||
    a.seconds - b.seconds ||
    compareText(a.id, b.id);

  const ready = crafts.filter((craft) => states.get(craft) === "ready").sort(byProfit);
  const waitsForLevel = (craft: HideoutCraft) => states.get(craft) === "level";
  const locked = crafts
    .filter((craft) => states.get(craft) !== "ready")
    .sort(
      (a, b) =>
        Number(waitsForLevel(b)) - Number(waitsForLevel(a)) || byStation(a, b) || byProfit(a, b),
    );
  const to = (list: readonly HideoutCraft[]): Entry[] =>
    list.map((craft) => ({ kind: "craft", key: craft.id, craft }));
  const lockedGroup = group("locked", "Locked", to(locked));
  if (search !== null) {
    return [group("ready", "You can start these", to(ready)), lockedGroup].filter(
      ({ count }) => count > 0,
    );
  }

  const inTime = ready.filter(({ seconds }) => seconds <= choice.seconds);
  const taken = new Set<string>();
  const best = inTime.filter((craft) => {
    if (taken.has(craft.station) || !isSure(craft) || (profit(craft) ?? 0) <= 0) return false;
    taken.add(craft.station);
    return true;
  });
  const wanted = inTime.filter(({ makes }) => wantedFor(view, makes.item) !== "");
  return [
    group(
      "best",
      "Best to start in each station",
      to(best),
      "The most profit you can make before you’re back, not counting fuel.",
    ),
    group(
      "wanted",
      "Makes found-in-raid items you need",
      to(wanted),
      "Crafted ones count as found in raid.",
    ),
    group(
      "rest",
      "Also possible",
      to(inTime.filter((craft) => !best.includes(craft) && !wanted.includes(craft))),
    ),
    group("long", "Takes longer than that", to(ready.filter((one) => !inTime.includes(one)))),
    lockedGroup,
  ].filter(({ count }) => count > 0);
}

/** What to say in place of an empty list of crafts. */
export const noCrafts = (query: string): string =>
  isSearch(query) ? `No craft makes or uses “${query.trim()}”.` : "No crafts here.";
