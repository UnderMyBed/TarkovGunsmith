import { DEFAULT_PROFILE, type AmmoData, type AmmoRound, type PlayerProfile } from "@tarkov/data";

/** A basic profile with every trader at `level`, but for those named. */
export function profileAt(
  level: number,
  traders: Partial<PlayerProfile["traders"]> = {},
): PlayerProfile {
  const all = Object.keys(DEFAULT_PROFILE.traders).map((trader) => [trader, level]);
  return {
    ...DEFAULT_PROFILE,
    traders: { ...(Object.fromEntries(all) as PlayerProfile["traders"]), ...traders },
  };
}

/** The captured round of that short name and caliber. */
export function roundNamed(data: AmmoData, shortName: string, caliber: string): AmmoRound {
  const round = data.rounds.find((r) => r.shortName === shortName && r.caliber === caliber);
  if (round === undefined) throw new Error(`no ${shortName} in ${caliber}`);
  return round;
}

export const C556 = "Caliber556x45NATO";
export const C762 = "Caliber762x39";
export const C12 = "Caliber12g";
