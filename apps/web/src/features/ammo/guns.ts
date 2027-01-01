import type { AmmoData } from "@tarkov/data";
import type { SavedBuild } from "../builds/saved-builds.js";

const MAX_CHIPS = 4;

/** One of the player's guns, to pick a caliber by. */
export interface GunChip {
  /** The build it is named after: the gun's last changed. */
  readonly buildId: string;
  readonly gunId: string;
  /** The build's name, or the gun's short name for a build with none. */
  readonly name: string;
  readonly caliber: string;
}

/** The player's builds, last changed first, by the gun each is of. One not in the data is left out. */
export function buildGuns(builds: readonly SavedBuild[], data: Pick<AmmoData, "guns">): GunChip[] {
  const guns = new Map(data.guns.map((gun) => [gun.id, gun]));
  return [...builds]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .flatMap(({ id: buildId, build }) => {
      const gun = guns.get(build.weaponId);
      if (gun === undefined) return [];
      const name = ("name" in build && build.name?.trim()) || gun.shortName;
      return [{ buildId, gunId: gun.id, name, caliber: gun.caliber }];
    });
}

/** The first four guns of {@link buildGuns}, one chip each, named after its last changed build. */
export function gunChips(builds: readonly SavedBuild[], data: Pick<AmmoData, "guns">): GunChip[] {
  const chips = new Map<string, GunChip>();
  for (const gun of buildGuns(builds, data)) {
    if (!chips.has(gun.gunId)) chips.set(gun.gunId, gun);
  }
  return [...chips.values()].slice(0, MAX_CHIPS);
}
