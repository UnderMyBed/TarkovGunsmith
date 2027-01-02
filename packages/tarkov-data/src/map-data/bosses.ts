import type { Position, Projector } from "./project.js";
import type { RawBoss } from "./read.js";
import type { MapBoss, MapSpot } from "./types.js";

/** What upstream calls them, and what the page does. Ones with the same name are one. */
const NAMES: Readonly<Record<string, string>> = {
  AF: "Russian Armed Forces",
  BEAR: "BEAR soldiers",
  "Black\nDivision": "Black Division",
  "Black Div.": "Black Division",
  Knight: "Knight and the Goons",
  Raider: "Raiders",
  Rogue: "Rogues",
  "UNTAR Patrolman": "UNTAR soldiers",
  "UNTAR QRF": "UNTAR reinforcements",
  "UNTAR Security": "UNTAR soldiers",
  "UNTAR Sniper": "UNTAR soldiers",
  USEC: "USEC soldiers",
};

/** On Icebreaker, Knight comes alone. */
const nameFor = (name: string, slug: string): string =>
  name === "Knight" && slug === "icebreaker" ? name : (NAMES[name] ?? name);

/** A name for the game's own use: "BotZonePmc1", "Concordia_1", "RedHouse". */
const INTERNAL = /\d|_|^[A-Z][a-z]+[A-Z]/;

const ANYWHERE = "Any scav spawn";

const percent = (share: number): number => Math.round(share * 100);

/** The chance, in percent, that at least one of several things with these chances happens. */
export const anyOf = (chances: readonly number[]): number =>
  percent(1 - chances.reduce((none, chance) => none * (1 - chance), 1));

/** Of a place's positions, the one nearest their middle. The middle itself may be inside a wall. */
function middle(positions: readonly Position[]): Position {
  const mean = (axis: "x" | "z") =>
    positions.reduce((sum, position) => sum + position[axis], 0) / positions.length;
  const [x, z] = [mean("x"), mean("z")];
  const distance = (position: Position) => (position.x - x) ** 2 + (position.z - z) ** 2;
  return positions.reduce((best, next) => (distance(next) < distance(best) ? next : best));
}

interface Found {
  readonly chances: number[];
  readonly called: number[];
  later: boolean;
  /** By upstream's name of the place. */
  readonly places: Map<
    string,
    { readonly name: string | null; readonly spot: MapSpot; readonly chances: number[] }
  >;
}

interface BossSources {
  readonly slug: string;
  readonly groups: readonly RawBoss[];
  /** How long a raid is, in minutes. */
  readonly minutes: number;
  /** A mob's translated name, by id. */
  readonly mobName: (id: string, at: string) => string;
  readonly project: Projector;
}

/** The bosses of a map in one mode, in upstream's order. Their followers are left out. */
export function readBosses({ slug, groups, minutes, mobName, project }: BossSources): MapBoss[] {
  const bosses = new Map<string, Found>();
  for (const group of groups) {
    const upstream = mobName(group.mob, `maps/${slug}/bosses`);
    if (upstream.endsWith("Follower")) continue;
    const name = nameFor(upstream, slug);
    const boss: Found = bosses.get(name) ?? {
      chances: [],
      called: [],
      later: false,
      places: new Map(),
    };
    bosses.set(name, boss);

    const isCalled = Boolean(group.spawnTrigger);
    // Past the raid's end is upstream's way to say that it doesn't know when.
    const isLater = !isCalled && group.spawnTime >= minutes * 60;
    if (isLater) boss.later = true;
    else (isCalled ? boss.called : boss.chances).push(group.spawnChance);

    for (const { name: where, chance, positions } of group.spawnLocations) {
      if (!positions?.length || where === ANYWHERE) continue;
      const isNamed = !INTERNAL.test(where) && where !== upstream && where !== name;
      const place = boss.places.get(where) ?? {
        name: isNamed ? where : null,
        spot: project.spot(middle(positions)),
        chances: [],
      };
      boss.places.set(where, place);
      if (!isCalled && !isLater) place.chances.push(group.spawnChance * chance);
    }
  }
  return [...bosses].map(([name, { chances, called, later, places }]) => ({
    name,
    chance: anyOf(chances),
    called: called.length > 0 ? [percent(Math.min(...called)), percent(Math.max(...called))] : null,
    later,
    places: [...places.values()].map(({ name: where, spot, chances: there }) => ({
      name: where,
      ...spot,
      chance: anyOf(there),
    })),
  }));
}
