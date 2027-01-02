import {
  lowerStation,
  raiseStation,
  stationLevel,
  type HideoutLog,
  type HideoutStation,
} from "@tarkov/data";
import { listed } from "../text/words.js";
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

/** The levels with a station at `level`, and whatever that raises or lowers. */
function moveTo(
  { data }: HideoutBook,
  levels: HideoutLog["levels"],
  station: HideoutStation,
  level: number,
) {
  const isUp = level >= stationLevel(station, levels);
  const move = isUp ? raiseStation : lowerStation;
  return { ...move(data.stations, levels, station.slug, level), isUp };
}

const itOrThem = (names: readonly string[]): string => (names.length === 1 ? "it" : "them");

function raisedText({ book, levels }: HideoutPlayer, slugs: readonly string[], max: number) {
  if (slugs.length === 0) return "";
  const names = slugs.map((slug) => `${stationName(book, slug)} ${levels.get(slug) ?? 0}`);
  return ` Set ${listed(names, max)} too, because it needs ${itOrThem(names)}.`;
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
  const isMore = moved.changed.length > 0 || now < level - 1;
  return change(
    log,
    next,
    `${station.name} is now level ${level}.` +
      raisedText(is, moved.changed, 3) +
      (opened.length === 0 ? "" : ` You can now work on ${listed(opened.map(upgradeName), 3)}.`) +
      (used.length === 0
        ? ""
        : ` Level ${level}’s items came off your counts${isMore ? ", but not what the other upgrades used" : ""}.`),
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
      (isUp ? raisedText(is, changed, 4) : "") +
      (isUp || lowered.length === 0
        ? ""
        : ` Lowered ${listed(lowered, 4)} too, because ${lowered.length === 1 ? "it needs" : "they need"} it.`),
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
  const levels = book.data.stations
    .filter(({ slug }) => before.levels[slug] !== after.levels[slug])
    .reduce(
      (left, station) => moveTo(book, left, station, stationLevel(station, before.levels)).levels,
      log.levels,
    );
  return { ...log, items, levels };
}
