import {
  lowerStation,
  possibleLevels,
  raiseStation,
  stationLevel,
  type HideoutLog,
  type HideoutStation,
} from "@tarkov/data";
import { listed, plural } from "../text/words.js";
import {
  isEventStation,
  stationName,
  upgradeName,
  type HideoutBook,
  type Upgrade,
} from "./book.js";
import { setItemCount } from "./counts.js";
import { held, hideoutPlayer, levelOf, type HideoutInput, type HideoutPlayer } from "./player.js";
import { nextLevels, upgradeState } from "./upgrades.js";

/** What {@link undoChange} needs to take a change back. */
export interface HideoutUndo {
  readonly before: HideoutLog;
  readonly after: HideoutLog;
}

/** A change to the player's levels: what to store, and what to tell them. */
export interface HideoutChange {
  readonly log: HideoutLog;
  readonly text: string;
  readonly undo: HideoutUndo;
}

const change = (before: HideoutLog, after: HideoutLog, text: string): HideoutChange => ({
  log: after,
  text,
  undo: { before, after },
});

/**
 * The levels with a station at `level`, and whatever that raises or lowers. Stored levels the game
 * can't have are put right first, as the page shows them.
 */
function moveTo(
  { data }: HideoutBook,
  stored: HideoutLog["levels"],
  station: HideoutStation,
  level: number,
) {
  const levels = possibleLevels(data.stations, stored);
  const isUp = level >= stationLevel(station, levels);
  const move = isUp ? raiseStation : lowerStation;
  return { ...move(data.stations, levels, station.slug, level), isUp };
}

const itOrThem = (names: readonly string[]): string => (names.length === 1 ? "it" : "them");

/** How many other stations a message names, so that it stays short on a phone. */
const MOST_NAMED = 3;
const named = (names: readonly string[], room = MOST_NAMED): string =>
  listed(names.length > room ? [...names.slice(0, room), `${names.length - room} more`] : names);

function raisedText({ book, levels }: HideoutPlayer, slugs: readonly string[]) {
  if (slugs.length === 0) return "";
  const names = slugs.map((slug) => `${stationName(book, slug)} ${levels.get(slug) ?? 0}`);
  return ` Set ${named(names)} too, because it needs ${itOrThem(names)}.`;
}

/** Marks an upgrade built: its items come off the counts, and what it needs is built too. */
export function buildUpgrade(input: HideoutInput, upgrade: Upgrade): HideoutChange {
  const { book, log } = input;
  const { station, level, items } = upgrade;
  const was = hideoutPlayer(input);
  const now = levelOf(was, station.slug);
  if (now >= level) return change(log, log, `${station.name} is already level ${now}.`);

  const moved = moveTo(book, log.levels, station, level);
  const used = items.filter(({ key }) => held(input, key) > 0);
  const next = used.reduce(
    (left, { key, count }) => setItemCount(left, key, held(input, key) - count),
    { ...log, levels: moved.levels },
  );
  const is = hideoutPlayer({ ...input, log: next });
  const waited = new Set(
    nextLevels(was)
      .filter((one) => upgradeState(was, one) === "locked")
      .map((one) => one.station),
  );
  const opened = nextLevels(is).filter(
    (one) =>
      one.station !== station &&
      waited.has(one.station) &&
      !isEventStation(one.station) &&
      upgradeState(is, one) !== "locked",
  );
  const room = MOST_NAMED - moved.changed.length;
  const openedText =
    room > 0 ? named(opened.map(upgradeName), room) : plural(opened.length, "more upgrade");
  const isMore = moved.changed.length > 0 || now < level - 1;
  return change(
    log,
    next,
    `${station.name} is now level ${level}.` +
      raisedText(is, moved.changed) +
      (opened.length === 0 ? "" : ` You can now work on ${openedText}.`) +
      (used.length === 0
        ? ""
        : ` ${isMore ? "Only level" : "Level"} ${level}’s items came off your counts.`),
  );
}

/** Sets a station's level, with what that takes of the others. Counts stay as they are. */
export function setStationLevel(
  input: HideoutInput,
  station: HideoutStation,
  level: number,
): HideoutChange {
  const { book, log } = input;
  const { levels, changed, isUp } = moveTo(book, log.levels, station, level);
  const next = { ...log, levels };
  const is = hideoutPlayer({ ...input, log: next });
  const to = levelOf(is, station.slug);
  const lowered = changed.map((slug) => `${stationName(book, slug)} to ${levelOf(is, slug)}`);
  return change(
    log,
    next,
    `${station.name} set to ${to === 0 ? "not built" : `level ${to}`}.` +
      (isUp ? raisedText(is, changed) : "") +
      (isUp || lowered.length === 0
        ? ""
        : ` Lowered ${named(lowered)} too, because ${lowered.length === 1 ? "it needs" : "they need"} it.`),
  );
}

const keysOf = (a: object, b: object): string[] => [
  ...new Set([...Object.keys(a), ...Object.keys(b)]),
];

/**
 * Takes a change back. What was changed since stays, here or in another tab: counts keep the
 * difference, and levels are raised or lowered only where the change moved them.
 */
export function undoChange(
  book: HideoutBook,
  log: HideoutLog,
  { before, after }: HideoutUndo,
): HideoutLog {
  const items = keysOf(before.items, after.items).reduce((left, key) => {
    const taken = (before.items[key] ?? 0) - (after.items[key] ?? 0);
    return taken === 0 ? left : setItemCount(left, key, (left.items[key] ?? 0) + taken);
  }, log).items;
  const isUntouched = keysOf(log.levels, after.levels).every(
    (slug) => (log.levels[slug] ?? 0) === (after.levels[slug] ?? 0),
  );
  if (isUntouched) return { ...log, items, levels: before.levels };
  const was = possibleLevels(book.data.stations, before.levels);
  const levels = book.data.stations
    .filter(({ slug }) => was[slug] !== after.levels[slug])
    .reduce(
      (left, station) => moveTo(book, left, station, stationLevel(station, was)).levels,
      log.levels,
    );
  return { ...log, items, levels };
}
