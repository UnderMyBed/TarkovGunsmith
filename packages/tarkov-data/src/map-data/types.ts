import type { SnapshotSource } from "../snapshot/types.js";

/**
 * Version of `maps.json`. Bump it with any change to {@link MapData} or to how it is packed: a tab
 * opened before a deploy is then asked to reload instead of misreading the new file.
 */
export const MAP_DATA_SCHEMA = 1;

/** The ways to play that upstream publishes maps for. Ways out, bosses and locks differ by mode. */
export const GAME_MODES = ["pvp", "pve", "season"] as const;
export type GameMode = (typeof GAME_MODES)[number];

/**
 * A spot on a map's drawing: `u` across and `v` down, each 0 to 1, and the position of its floor
 * in {@link MapDrawing.floors}. All 0 on a map without a drawing.
 */
export interface MapSpot {
  readonly u: number;
  readonly v: number;
  readonly floor: number;
}

export interface MapDrawing {
  readonly width: number;
  readonly height: number;
  /** How many metres of the game the drawing is across. */
  readonly metres: number;
  /**
   * The ground first. `image` is the file's name under `/maps/`, or `null` for a level spots can
   * be on that has no drawing of its own.
   */
  readonly floors: readonly { readonly name: string; readonly image: string | null }[];
}

/** What upstream leaves out about a way out, kept by hand in `exit-notes.ts`. */
export interface ExitNote {
  /** What to do, as a sentence without its full stop. */
  readonly text: string;
  /** The same in a word or two, for a label. */
  readonly tag: string;
  /** Names of the items to bring. */
  readonly bring: readonly string[];
  /** Whether the text already says when to use the exit's switch. */
  readonly saysSwitch: boolean;
}

export interface MapExit extends MapSpot {
  /** Unique within its map and mode, and stable while the data is. */
  readonly id: string;
  /** Without "(Flare)" or "(Co-op)", which are fields of their own. */
  readonly name: string;
  /** `shared`: a PMC and a player Scav both may use it. */
  readonly side: "pmc" | "scav" | "shared";
  readonly cost: { readonly item: string; readonly count: number } | null;
  readonly flare: boolean;
  /** It needs a PMC and a player Scav together. */
  readonly coop: boolean;
  /** In the order they are used. Empty when none is known. */
  readonly switches: readonly MapSpot[];
  readonly note: ExitNote | null;
}

/** One way on to another map, wherever it can be taken from. */
export interface MapTransit {
  /** The slug of the map it leads to. */
  readonly to: string;
  readonly spots: readonly MapSpot[];
  /** What the map it leads to asks for, as a sentence without its full stop. */
  readonly need: string | null;
  /** Only PMCs may take it. */
  readonly pmcOnly: boolean;
}

/** A boss, or a group of soldiers, with every group of one name taken together. */
export interface MapBoss {
  readonly name: string;
  /** Chance in percent that at least one group is in the raid, without anyone calling it. */
  readonly chance: number;
  /** The lowest and highest chance, in percent, of the groups a lever or switch calls. */
  readonly called: readonly [number, number] | null;
  /** Some of it comes during the raid, and upstream doesn't say how likely that is. */
  readonly later: boolean;
  readonly places: readonly (MapSpot & {
    /** `null` when upstream has only an internal name for it. */
    readonly name: string | null;
    /** Chance in percent to be at this place. 0 when it isn't known. */
    readonly chance: number;
  })[];
}

export interface MapLock {
  /** The key's name. */
  readonly key: string;
  /** The key's item id. */
  readonly item: string;
  readonly spots: readonly MapSpot[];
}

/** What of a map depends on the mode. */
export interface MapMode {
  /** Names of the items that let a player in, any of them. Empty when none is needed. */
  readonly access: readonly string[];
  readonly exits: readonly MapExit[];
  readonly bosses: readonly MapBoss[];
  /** Night-time Factory's. `null` on every other map. */
  readonly nightBosses: readonly MapBoss[] | null;
  readonly locks: readonly MapLock[];
}

export interface GameMap {
  /** The slug the quest data calls it by. */
  readonly slug: string;
  readonly name: string;
  /** How long a raid is. */
  readonly minutes: number;
  /** "9-12". Empty when upstream has none. */
  readonly players: string;
  /** `null` when there is no drawing that may be used. */
  readonly drawing: MapDrawing | null;
  readonly transits: readonly MapTransit[];
  /** Hidden stashes. */
  readonly stashes: readonly MapSpot[];
  readonly modes: Readonly<Record<GameMode, MapMode>>;
}

/** Every map, generated at build time and served packed as `/data/maps.json`. */
export interface MapData {
  readonly schema: number;
  readonly source: SnapshotSource;
  /** When the documents were read: the same as the quest data's. */
  readonly dataAsOf: string;
  /**
   * The modes upstream publishes now, in the order to offer them. The records of one that is not
   * here are PvP's.
   */
  readonly gameModes: readonly GameMode[];
  /** In alphabetical order of name. */
  readonly maps: readonly GameMap[];
  /**
   * Where quest steps are done, by upstream's objective id. Spots of one step within 14 m of each
   * other are one. A step without a known place has no entry.
   */
  readonly places: Readonly<
    Record<string, readonly (MapSpot & { /** Slug. */ readonly map: string })[]>
  >;
}
