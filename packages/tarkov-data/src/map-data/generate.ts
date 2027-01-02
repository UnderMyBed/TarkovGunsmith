import { newestUpdated } from "../prices/table.js";
import { mergedSlug } from "../quest-data/maps.js";
import type { QuestDocuments } from "../quest-data/read.js";
import {
  collectProblems,
  compareStrings,
  floorProblems,
  isRecord,
  untranslated,
  type Fail,
} from "../snapshot/records.js";
import type { SnapshotSource } from "../snapshot/types.js";
import { readBosses } from "./bosses.js";
import { mapCounts } from "./counts.js";
import { DRAWINGS } from "./drawings.js";
import { EXIT_NOTES, TRANSIT_NEEDS } from "./exit-notes.js";
import { readExits } from "./exits.js";
import { itemNames } from "./items.js";
import { MAP_FLOORS } from "./limits.js";
import { modeReader, type ModeReader } from "./modes.js";
import { readPlaces } from "./places.js";
import { projector, type Projector } from "./project.js";
import type { MapDocuments, RawMap, RawNight } from "./read.js";
import {
  GAME_MODES,
  MAP_DATA_SCHEMA,
  type GameMap,
  type GameMode,
  type MapData,
  type MapLock,
  type MapMode,
  type MapTransit,
} from "./types.js";

/** The containers a player calls hidden stashes. */
const STASHES: readonly string[] = ["Buried barrel cache", "Ground cache"];

/** Upstream has no ways out of these. */
const WITHOUT_EXITS: ReadonlySet<string> = new Set(["terminal"]);

const NO_SEASON_FLOORS = { seasonExits: 0, seasonBosses: 0, seasonLocks: 0 };

type Warn = (text: string) => void;

interface Items {
  readonly name: (id: string, at: string) => string;
  /** Whether upstream has a record of it. `what` says what it is, for the warning. */
  readonly has: (id: string, what: string) => boolean;
}

/** The ids of the containers that are hidden stashes. Other containers are not checked. */
function stashContainers(containers: Readonly<Record<string, unknown>>, fail: Fail): Set<string> {
  const called = (name: string) =>
    Object.keys(containers).filter((id) => {
      const container = containers[id];
      return isRecord(container) && container["name"] === name;
    });
  for (const name of STASHES) {
    if (called(name).length === 0) fail(`lootContainers: none is called ${name}`);
  }
  return new Set(STASHES.flatMap(called));
}

/** A map's transits in PvP, which the other modes share. One that leads to a map twice is one. */
function readTransits(
  raw: RawMap,
  slugById: ReadonlyMap<string, string>,
  project: Projector,
  fail: Fail,
): MapTransit[] {
  const spots = new Map<string, MapTransit["spots"][number][]>();
  for (const { map, position } of raw.transits) {
    const slug = slugById.get(map);
    if (slug === undefined) {
      fail(`maps/${raw.normalizedName}: a transit leads to ${map}, not in the maps document`);
      continue;
    }
    const to = mergedSlug(slug);
    spots.set(to, [...(spots.get(to) ?? []), project.spot(position)]);
  }
  return [...spots].map(([to, at]) => {
    const need = TRANSIT_NEEDS[to] ?? null;
    return { to, spots: at, need, pmcOnly: need !== null };
  });
}

/** Every lock that takes a key, by key, in order of the key's name. */
function readLocks(raw: RawMap, project: Projector, { has, name }: Items, at: string): MapLock[] {
  const locks = new Map<string, MapLock & { spots: MapLock["spots"][number][] }>();
  for (const { key: item, position } of raw.locks) {
    if (item === null || !has(item, `${raw.normalizedName}: key`)) continue;
    const lock = locks.get(item) ?? { key: name(item, at), item, spots: [] };
    locks.set(item, lock);
    lock.spots.push(project.spot(position));
  }
  return [...locks.values()].sort(
    (a, b) => compareStrings(a.key, b.key) || compareStrings(a.item, b.item),
  );
}

/** Report a map that is all there but for one kind of record. */
function checkWhole(slug: string, mode: GameMode, records: MapMode, fail: Fail, warn: Warn): void {
  if (records.exits.length === 0 && !WITHOUT_EXITS.has(slug)) {
    fail(`maps/${slug}/${mode}: no ways out`);
  }
  if (records.bosses.length === 0) warn(`maps/${slug}/${mode}: no bosses`);
}

/**
 * Build the Maps page's data from the quest data's documents and every mode's maps.
 *
 * Strict like the other game data, about what the file holds: every record must parse, and every
 * mob, price and map it names must resolve. Problems are collected into one `SnapshotDriftError`.
 * Built from `upstream`, it must also meet {@link MAP_FLOORS}.
 *
 * What costs the page one record goes to `warn`: a key or access item without a record, a way out or
 * two off the drawing, a map that one mode lacks, which then has PvP's records, and a hand-kept note
 * that matches nothing. So does a season that is over: its records are then PvP's.
 */
export function buildMapData(
  docs: Pick<QuestDocuments, "items" | "tasks">,
  modes: MapDocuments,
  source: SnapshotSource,
  warn: Warn = () => undefined,
): MapData {
  const { fail, throwIfProblems } = collectProblems();
  if (!isRecord(docs.items) || !isRecord(docs.items.items)) fail("items: expected `items` map");
  if (!isRecord(docs.tasks) || !isRecord(docs.tasks.tasks)) fail("tasks: expected `tasks` map");
  const gameModes = GAME_MODES.filter((mode) => modes[mode] !== null);
  for (const mode of gameModes) {
    for (const list of ["maps", "mobs", "lootContainers"] as const) {
      if (!isRecord(modes[mode]!.document[list])) fail(`maps/${mode}: expected \`${list}\` map`);
    }
  }
  throwIfProblems();

  const dataAsOf = newestUpdated(docs.items.items);
  if (dataAsOf === null) fail("items: no item carries an `updated` timestamp");

  const warnings = new Set<string>();
  const note: Warn = (text) => void warnings.add(text);
  const items: Items = {
    name: itemNames(docs.items.items, fail),
    has: (id, what) => {
      const found = docs.items.items[id] !== undefined;
      if (!found) note(`${what} ${id} is not in the items document`);
      return found;
    },
  };
  const pvpReader = modeReader("pvp", modes.pvp, fail);
  const readers: Record<GameMode, ModeReader | null> = {
    pvp: pvpReader,
    pve: modeReader("pve", modes.pve, fail),
    season: modes.season && modeReader("season", modes.season, fail),
  };
  if (modes.season === null) note("season: upstream has no maps for it, so it is left out");
  const { heads, texts } = pvpReader;
  const slugById = new Map(heads.map((head) => [head.id, head.normalizedName]));
  const slugs = new Set(slugById.values());
  for (const slug of Object.keys(DRAWINGS)) {
    if (!slugs.has(slug)) fail(`maps: no map is called ${slug}, which has a drawing`);
  }
  for (const mode of gameModes) {
    for (const { normalizedName: slug } of readers[mode]!.heads) {
      if (!slugs.has(slug)) note(`${slug}: only ${mode} has this map, so it is left out`);
    }
  }
  const stashIds = stashContainers(modes.pvp.document.lootContainers, fail);

  const noted = new Set<string>();
  const readMap = ({ normalizedName: slug, name }: (typeof heads)[number]): GameMap[] => {
    if (!texts.has(name)) fail(untranslated(`maps/${slug}`, "name"));
    const pvp = pvpReader.map(slug);
    if (pvp === null) return [];
    const project = projector(slug);
    const readMode = (mode: GameMode, own: ModeReader): MapMode | null => {
      if (!own.hasMap(slug) && mode !== "pvp") note(`${slug}: ${mode} lacks it, so it has PvP's`);
      const reader = own.hasMap(slug) ? own : pvpReader;
      const raw = reader === pvpReader ? pvp : reader.map(slug);
      if (raw === null) return null;
      const at = `maps/${mode}/${slug}`;
      const night = reader.night(slug);
      const bossesOf = ({ bosses: groups, raidDuration: minutes }: RawNight) =>
        readBosses({ slug, groups, minutes, mobName: reader.mobName, project });
      const records: MapMode = {
        access: raw.accessKeys
          .filter((id) => items.has(id, `${slug}: access item`))
          .map((id) => items.name(id, at)),
        exits: readExits({
          ...{ slug, mode, raw, project, fail },
          itemName: items.name,
          texts: reader.texts,
          pvp: { raw: pvp, texts },
          noted: (exit) => noted.add(`${slug}: ${exit}`),
          warn: note,
        }),
        bosses: bossesOf(raw),
        nightBosses: night && bossesOf(night),
        locks: readLocks(raw, project, items, at),
      };
      checkWhole(slug, mode, records, fail, note);
      return records;
    };
    const ofPvp = readMode("pvp", pvpReader)!; // its map has been read
    const recordsOf = (mode: GameMode): MapMode => {
      const own = readers[mode];
      // A map that can't be read is reported already.
      return (own && readMode(mode, own)) ?? ofPvp;
    };
    return [
      {
        slug,
        name,
        minutes: pvp.raidDuration,
        players: pvp.players ?? "",
        drawing: project.drawing,
        transits: readTransits(pvp, slugById, project, fail),
        stashes: pvp.lootContainers
          .filter(({ lootContainer }) => stashIds.has(lootContainer))
          .map(({ position }) => project.spot(position)),
        modes: { pvp: ofPvp, pve: recordsOf("pve"), season: recordsOf("season") },
      },
    ];
  };
  const maps = heads
    .filter(({ normalizedName: slug }) => mergedSlug(slug) === slug)
    .flatMap(readMap)
    .sort((a, b) => compareStrings(a.name, b.name));
  const places = readPlaces(docs.tasks.tasks, slugById, fail);
  if (source === "upstream") {
    // Without a season, its counts are PvP's.
    const floors = modes.season === null ? { ...MAP_FLOORS, ...NO_SEASON_FLOORS } : MAP_FLOORS;
    floorProblems(mapCounts({ maps, places }), floors).forEach(fail);
  }
  throwIfProblems();

  warnOfUnusedNotes(maps, noted, note);
  for (const text of warnings) warn(text);
  return {
    schema: MAP_DATA_SCHEMA,
    source,
    dataAsOf: dataAsOf!, // null has already failed the build above
    gameModes,
    maps,
    places,
  };
}

/** Report each hand-kept note that matches nothing. `noted` are the ways out that have one. */
function warnOfUnusedNotes(maps: readonly GameMap[], noted: ReadonlySet<string>, warn: Warn): void {
  for (const [slug, exits] of Object.entries(EXIT_NOTES)) {
    for (const name of Object.keys(exits)) {
      if (!noted.has(`${slug}: ${name}`)) warn(`no way out matches the note for ${slug}: ${name}`);
    }
  }
  const reached = new Set(maps.flatMap((map) => map.transits.map(({ to }) => to)));
  for (const slug of Object.keys(TRANSIT_NEEDS)) {
    if (!reached.has(slug)) warn(`no transit leads to ${slug}, which has a note`);
  }
}
