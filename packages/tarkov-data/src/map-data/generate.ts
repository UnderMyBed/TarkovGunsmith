import { read } from "../ammo-data/read.js";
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
import { EXIT_NOTES, TRANSIT_NEEDS } from "./exit-notes.js";
import { readExits } from "./exits.js";
import { itemNames } from "./items.js";
import { MAP_FLOORS } from "./limits.js";
import { readPlaces } from "./places.js";
import { projector, type Projector } from "./project.js";
import {
  mapHeadSchema,
  mapSchema,
  namedSchema,
  nightMapSchema,
  type MapDocuments,
  type ModeDocument,
  type RawMap,
  type RawNight,
} from "./read.js";
import {
  GAME_MODES,
  MAP_DATA_SCHEMA,
  type GameMap,
  type GameMode,
  type MapData,
  type MapLock,
  type MapTransit,
} from "./types.js";

/** The version of a map that the page shows, where it isn't upstream's map of that slug. */
const SHOWN_AS: Readonly<Record<string, string>> = { "ground-zero": "ground-zero-21" };
/** The night-time version of a map, by the slug of the map. */
const NIGHT: Readonly<Record<string, string>> = { factory: "night-factory" };

/** The containers a player calls hidden stashes. */
const STASHES: readonly string[] = ["Buried barrel cache", "Ground cache"];

type ItemName = (id: string, at: string) => string;
type Warn = (text: string) => void;

/** One mode's document, by what the page asks of it. */
function modeReader(mode: GameMode, { document, texts }: ModeDocument, fail: Fail) {
  const heads = Object.entries(document.maps).flatMap(([id, raw]) => {
    const head = read(mapHeadSchema, raw, `maps/${mode}/${id}`, fail);
    return head === null ? [] : [head];
  });
  const rawOf = (slug: string): unknown => {
    const head = heads.find((one) => one.normalizedName === slug);
    if (head === undefined) fail(`maps/${mode}: no map is called ${slug}`);
    return head && document.maps[head.id];
  };
  /** The name of a mob or a container. */
  const nameIn = (list: "mobs" | "lootContainers") => (id: string, at: string) => {
    const named = read(namedSchema, document[list][id], `${at}: ${list}/${id}`, fail);
    if (named !== null && !texts.has(named.name)) fail(untranslated(`${list}/${id}`, "name"));
    return named?.name ?? "";
  };
  return {
    texts,
    heads,
    mobName: nameIn("mobs"),
    containers: Object.keys(document.lootContainers).map((id) => ({
      id,
      name: nameIn("lootContainers")(id, `maps/${mode}`),
    })),
    map: (slug: string): RawMap | null => {
      const raw = rawOf(SHOWN_AS[slug] ?? slug);
      return raw === undefined ? null : read(mapSchema, raw, `maps/${mode}/${slug}`, fail);
    },
    night: (slug: string): RawNight | null => {
      const raw = NIGHT[slug] === undefined ? undefined : rawOf(NIGHT[slug]);
      if (raw === undefined) return null;
      return read(nightMapSchema, raw, `maps/${mode}/${NIGHT[slug]}`, fail);
    },
  };
}
type ModeReader = ReturnType<typeof modeReader>;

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
function readLocks(raw: RawMap, project: Projector, itemName: ItemName, at: string): MapLock[] {
  const locks = new Map<string, MapLock & { spots: MapLock["spots"][number][] }>();
  for (const { key: item, position } of raw.locks) {
    if (item === null) continue;
    const lock = locks.get(item) ?? { key: itemName(item, at), item, spots: [] };
    locks.set(item, lock);
    lock.spots.push(project.spot(position));
  }
  return [...locks.values()].sort(
    (a, b) => compareStrings(a.key, b.key) || compareStrings(a.item, b.item),
  );
}

/**
 * Build the Maps page's data from the quest data's documents and every mode's maps.
 *
 * Strict like the other game data, about what the file holds: every map the page shows must be in
 * every mode, every id it names must resolve, and no way out may be off its drawing. Problems are
 * collected into one `SnapshotDriftError`. Built from `upstream`, it must also meet
 * {@link MAP_FLOORS}. A hand-kept note that no longer matches anything only goes to `warn`, as does
 * an access item upstream has no record of.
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
  for (const mode of GAME_MODES) {
    for (const list of ["maps", "mobs", "lootContainers"] as const) {
      if (!isRecord(modes[mode].document[list])) fail(`maps/${mode}: expected \`${list}\` map`);
    }
  }
  throwIfProblems();

  const dataAsOf = newestUpdated(docs.items.items);
  if (dataAsOf === null) fail("items: no item carries an `updated` timestamp");

  const items = docs.items.items;
  const itemName = itemNames(items, fail);
  const readers = Object.fromEntries(
    GAME_MODES.map((mode) => [mode, modeReader(mode, modes[mode], fail)]),
  ) as Record<GameMode, ModeReader>;
  const { heads, texts, containers } = readers.pvp;
  const slugById = new Map(heads.map((head) => [head.id, head.normalizedName]));
  const stashIds = new Set(
    containers.filter(({ name }) => STASHES.includes(name)).map(({ id }) => id),
  );
  for (const name of STASHES) {
    if (!containers.some((container) => container.name === name)) {
      fail(`lootContainers: none is called ${name}`);
    }
  }

  const noted = new Set<string>();
  const unknownAccess = new Set<string>();
  const readMap = ({ normalizedName: slug, name }: (typeof heads)[number]): GameMap[] => {
    if (!texts.has(name)) fail(untranslated(`maps/${slug}`, "name"));
    const pvp = readers.pvp.map(slug);
    if (pvp === null) return [];
    const project = projector(slug);
    const modeOf = (mode: GameMode): GameMap["modes"][GameMode] => {
      const reader = readers[mode];
      const raw = mode === "pvp" ? pvp : reader.map(slug);
      const at = `maps/${mode}/${slug}`;
      if (raw === null) {
        return { access: [], exits: [], bosses: [], nightBosses: null, locks: [] };
      }
      const night = reader.night(slug);
      const bossesOf = ({ bosses: groups, raidDuration: minutes }: RawNight) =>
        readBosses({ slug, groups, minutes, mobName: reader.mobName, project });
      return {
        access: raw.accessKeys.flatMap((id) => {
          if (items[id] !== undefined) return [itemName(id, at)];
          unknownAccess.add(`${slug}: access item ${id} is not in the items document`);
          return [];
        }),
        exits: readExits({
          ...{ slug, mode, raw, project, itemName, fail },
          texts: reader.texts,
          pvp: { raw: pvp, texts },
          noted: (exit) => noted.add(`${slug}: ${exit}`),
        }),
        bosses: bossesOf(raw),
        nightBosses: night && bossesOf(night),
        locks: readLocks(raw, project, itemName, at),
      };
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
        modes: { pvp: modeOf("pvp"), pve: modeOf("pve"), season: modeOf("season") },
      },
    ];
  };
  const maps = heads
    .filter(({ normalizedName: slug }) => mergedSlug(slug) === slug)
    .flatMap(readMap)
    .sort((a, b) => compareStrings(a.name, b.name));
  const places = readPlaces(docs.tasks.tasks, slugById, fail);
  if (source === "upstream") floorProblems(mapCounts({ maps, places }), MAP_FLOORS).forEach(fail);
  throwIfProblems();

  for (const text of unknownAccess) warn(text);
  const notes = Object.entries(EXIT_NOTES).flatMap(([slug, exits]) =>
    Object.keys(exits).map((name) => `${slug}: ${name}`),
  );
  for (const note of notes) {
    if (!noted.has(note)) warn(`no way out matches the note for ${note}`);
  }
  const reached = new Set(maps.flatMap((map) => map.transits.map(({ to }) => to)));
  for (const slug of Object.keys(TRANSIT_NEEDS)) {
    if (!reached.has(slug)) warn(`no transit leads to ${slug}, which has a note`);
  }

  return {
    schema: MAP_DATA_SCHEMA,
    source,
    dataAsOf: dataAsOf!, // null has already failed the build above
    gameModes: GAME_MODES,
    maps,
    places,
  };
}

/** What {@link MAP_FLOORS} holds an upstream build to. */
export function mapCounts({ maps, places }: Pick<MapData, "maps" | "places">) {
  const inMode = (mode: GameMode) => {
    const all = maps.map((map) => map.modes[mode]);
    return {
      exits: all.flatMap(({ exits }) => exits),
      bosses: all.flatMap(({ bosses }) => bosses),
      locks: all.flatMap(({ locks }) => locks.flatMap(({ spots }) => spots)),
    };
  };
  const [pvp, pve, season] = [inMode("pvp"), inMode("pve"), inMode("season")];
  const spots = Object.values(places).flat();
  return {
    maps: maps.length,
    drawn: maps.filter((map) => map.drawing !== null).length,
    transits: maps.flatMap((map) => map.transits).length,
    stashes: maps.flatMap((map) => map.stashes).length,
    withAccess: maps.filter((map) => map.modes.pvp.access.length > 0).length,
    nightBosses: maps.flatMap((map) => map.modes.pvp.nightBosses ?? []).length,
    pvpExits: pvp.exits.length,
    pveExits: pve.exits.length,
    seasonExits: season.exits.length,
    paidExits: pvp.exits.filter((exit) => exit.cost !== null).length,
    switchedExits: pvp.exits.filter((exit) => exit.switches.length > 0).length,
    coopExits: pvp.exits.filter((exit) => exit.coop).length,
    pvpBosses: pvp.bosses.length,
    pveBosses: pve.bosses.length,
    seasonBosses: season.bosses.length,
    bossPlaces: pvp.bosses.flatMap((boss) => boss.places).length,
    calledBosses: pvp.bosses.filter((boss) => boss.called !== null).length,
    pvpLocks: pvp.locks.length,
    pveLocks: pve.locks.length,
    seasonLocks: season.locks.length,
    placedSteps: Object.keys(places).length,
    places: spots.length,
    upstairs: spots.filter((spot) => spot.floor > 0).length,
  };
}
