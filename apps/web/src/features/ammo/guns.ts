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

/** The guns of the player's last changed builds, one chip each. A gun not in the data has none. */
export function gunChips(builds: readonly SavedBuild[], data: Pick<AmmoData, "guns">): GunChip[] {
  const guns = new Map(data.guns.map((gun) => [gun.id, gun]));
  const chips = new Map<string, GunChip>();
  for (const { id: buildId, build } of [...builds].sort((a, b) => b.updatedAt - a.updatedAt)) {
    const gun = guns.get(build.weaponId);
    if (gun === undefined || chips.has(gun.id)) continue;
    const name = ("name" in build && build.name?.trim()) || gun.shortName;
    chips.set(gun.id, { buildId, gunId: gun.id, name, caliber: gun.caliber });
  }
  return [...chips.values()].slice(0, MAX_CHIPS);
}
