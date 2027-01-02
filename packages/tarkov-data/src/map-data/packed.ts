import { lean } from "../snapshot/lean.js";
import type {
  GameMap,
  GameMode,
  MapBoss,
  MapData,
  MapExit,
  MapLock,
  MapMode,
  MapSpot,
  MapTransit,
} from "./types.js";

/** `u` and `v` in ten-thousandths, and the floor unless it is the ground. */
type PackedSpot = readonly [number, number, number?];

type Placed<T extends MapSpot> = Omit<T, keyof MapSpot> & { readonly at: PackedSpot };
type PackedExit = Omit<Placed<MapExit>, "switches"> & { readonly switches: readonly PackedSpot[] };
type PackedPlace = Placed<MapBoss["places"][number]>;
type PackedBoss = Omit<MapBoss, "places"> & { readonly places: readonly Partial<PackedPlace>[] };
/** The key's position in {@link PackedMapData.keys}, then where its locks are. */
type PackedLock = readonly [number, ...PackedSpot[]];
type PackedTransit = Omit<MapTransit, "spots"> & { readonly spots: readonly PackedSpot[] };

interface PackedMode {
  readonly access: readonly string[];
  readonly exits: readonly Partial<PackedExit>[];
  readonly bosses: readonly Partial<PackedBoss>[];
  readonly nightBosses: readonly Partial<PackedBoss>[] | null;
  readonly locks: readonly PackedLock[];
}
/** A mode beside PvP: a list PvP has too is left out, and an entry PvP has is its position there. */
type PackedOtherMode = {
  readonly [K in keyof PackedMode]?:
    readonly (NonNullable<PackedMode[K]>[number] | number)[] | null;
};

type PackedMap = Omit<GameMap, "transits" | "stashes" | "modes"> & {
  readonly transits: readonly PackedTransit[];
  readonly stashes: readonly PackedSpot[];
  readonly pvp: PackedMode;
  readonly pve: PackedOtherMode;
  readonly season: PackedOtherMode;
};

/**
 * {@link MapData} as `/data/maps.json` holds it: the same data, written to download small. Only
 * {@link packMapData} and {@link unpackMapData} read this shape.
 */
export type PackedMapData = Omit<MapData, "maps" | "places"> & {
  /** The id and name of every key a lock takes. */
  readonly keys: readonly (readonly [string, string])[];
  readonly maps: readonly PackedMap[];
  /** By objective id. The first number is the map's position in `maps`. */
  readonly places: Readonly<Record<string, readonly (readonly [number, ...PackedSpot])[]>>;
};

const USUAL_EXIT = {
  side: "pmc",
  cost: null,
  flare: false,
  coop: false,
  switches: [],
  note: null,
} as const;
const USUAL_BOSS = { chance: 0, called: null, later: false, places: [] } as const;
const USUAL_PLACE = { name: null, chance: 0 } as const;

const UNIT = 10_000;
const packSpot = ({ u, v, floor }: MapSpot): PackedSpot => {
  const [across, down] = [Math.round(u * UNIT), Math.round(v * UNIT)];
  return floor === 0 ? [across, down] : [across, down, floor];
};
const unpackSpot = ([across, down, floor = 0]: PackedSpot): MapSpot => ({
  u: across / UNIT,
  v: down / UNIT,
  floor,
});

/** The value with its spot in one field. */
function withSpot<T extends MapSpot>(value: T): Placed<T> {
  const { u, v, floor, ...rest } = value;
  return { ...rest, at: packSpot({ u, v, floor }) };
}

const packExit = (exit: MapExit): Partial<PackedExit> =>
  lean<PackedExit>({ ...withSpot(exit), switches: exit.switches.map(packSpot) }, USUAL_EXIT);
function unpackExit(lacking: Partial<PackedExit>): MapExit {
  const { at, switches, ...exit } = { ...USUAL_EXIT, ...lacking } as PackedExit;
  return { ...exit, ...unpackSpot(at), switches: switches.map(unpackSpot) };
}

const packBoss = (boss: MapBoss): Partial<PackedBoss> =>
  lean<PackedBoss>(
    { ...boss, places: boss.places.map((place) => lean(withSpot(place), USUAL_PLACE)) },
    USUAL_BOSS,
  );
function unpackBoss(lacking: Partial<PackedBoss>): MapBoss {
  const boss = { ...USUAL_BOSS, ...lacking } as PackedBoss;
  return {
    ...boss,
    places: boss.places.map((place) => {
      const { at, ...rest } = { ...USUAL_PLACE, ...place } as PackedPlace;
      return { ...rest, ...unpackSpot(at) };
    }),
  };
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** A mode with what PvP has too pointed at, or left out. */
function packOther(mode: PackedMode, pvp: PackedMode): PackedOtherMode {
  const lists = Object.entries(mode) as [keyof PackedMode, readonly unknown[] | null][];
  return Object.fromEntries(
    lists
      .filter(([key, list]) => !same(list, pvp[key]))
      .map(([key, list]) => {
        const known = new Map((pvp[key] ?? []).map((one, index) => [JSON.stringify(one), index]));
        return [key, list && list.map((one) => known.get(JSON.stringify(one)) ?? one)];
      }),
  );
}
function unpackOther(mode: PackedOtherMode, pvp: PackedMode): PackedMode {
  const whole = Object.entries(mode) as [keyof PackedMode, readonly unknown[] | null][];
  return {
    ...pvp,
    ...Object.fromEntries(
      whole.map(([key, list]) => [
        key,
        list && list.map((one) => (typeof one === "number" ? pvp[key]?.[one] : one)),
      ]),
    ),
  };
}

/** The map data as it is served. Loses nothing: {@link unpackMapData} gives it back. */
export function packMapData(data: MapData): PackedMapData {
  const keys = new Map<string, { readonly index: number; readonly name: string }>();
  const packLock = ({ item, key, spots }: MapLock): PackedLock => {
    const held = keys.get(item) ?? { index: keys.size, name: key };
    keys.set(item, held);
    return [held.index, ...spots.map(packSpot)];
  };
  const packMode = (mode: MapMode): PackedMode => ({
    access: mode.access,
    exits: mode.exits.map(packExit),
    bosses: mode.bosses.map(packBoss),
    nightBosses: mode.nightBosses && mode.nightBosses.map(packBoss),
    locks: mode.locks.map(packLock),
  });
  const maps = data.maps.map(({ modes, transits, stashes, ...map }): PackedMap => {
    const pvp = packMode(modes.pvp);
    return {
      ...map,
      transits: transits.map((transit) => ({ ...transit, spots: transit.spots.map(packSpot) })),
      stashes: stashes.map(packSpot),
      pvp,
      pve: packOther(packMode(modes.pve), pvp),
      season: packOther(packMode(modes.season), pvp),
    };
  });
  const positions = new Map(data.maps.map(({ slug }, index) => [slug, index]));
  const places = Object.entries(data.places).map(([step, spots]) => [
    step,
    spots.map((spot) => {
      const map = positions.get(spot.map);
      if (map === undefined) throw new Error(`step ${step} is on ${spot.map}, which has no map`);
      return [map, ...packSpot(spot)];
    }),
  ]);
  return {
    ...data,
    keys: [...keys].map(([item, { name }]) => [item, name]),
    maps,
    places: Object.fromEntries(places) as PackedMapData["places"],
  };
}

/** The map data every reader uses, from the served file. */
export function unpackMapData({ keys, ...packed }: PackedMapData): MapData {
  const unpackMode = (mode: PackedMode): MapMode => ({
    access: mode.access,
    exits: mode.exits.map(unpackExit),
    bosses: mode.bosses.map(unpackBoss),
    nightBosses: mode.nightBosses && mode.nightBosses.map(unpackBoss),
    locks: mode.locks.map(([index, ...spots]) => {
      const key = keys[index];
      if (key === undefined) throw new Error(`maps.json: no key at position ${index}`);
      return { key: key[1], item: key[0], spots: spots.map(unpackSpot) };
    }),
  });
  const maps = packed.maps.map(({ pvp, pve, season, ...map }): GameMap => {
    const modes: Record<GameMode, PackedMode> = {
      pvp,
      pve: unpackOther(pve, pvp),
      season: unpackOther(season, pvp),
    };
    return {
      ...map,
      transits: map.transits.map((transit) => ({
        ...transit,
        spots: transit.spots.map(unpackSpot),
      })),
      stashes: map.stashes.map(unpackSpot),
      modes: {
        pvp: unpackMode(modes.pvp),
        pve: unpackMode(modes.pve),
        season: unpackMode(modes.season),
      },
    };
  });
  const places = Object.entries(packed.places).map(([step, spots]) => [
    step,
    spots.map(([index, ...spot]) => {
      const map = maps[index];
      if (map === undefined) throw new Error(`maps.json: no map at position ${index}`);
      return { map: map.slug, ...unpackSpot(spot) };
    }),
  ]);
  return { ...packed, maps, places: Object.fromEntries(places) as MapData["places"] };
}
