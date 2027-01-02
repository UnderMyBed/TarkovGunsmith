import type { GameMode, MapData } from "./types.js";

/** What `MAP_FLOORS` holds an upstream build to. */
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
