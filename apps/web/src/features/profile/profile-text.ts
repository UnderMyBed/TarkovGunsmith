import { FLEA_UNLOCK_LEVEL, type PlayerProfile } from "@tarkov/data";

/** "traders LL2", or "traders LL1 to LL3" when they differ. */
export function tradersText({ traders }: Pick<PlayerProfile, "traders">): string {
  const levels = Object.values(traders);
  const low = Math.min(...levels);
  const high = Math.max(...levels);
  return low === high ? `traders LL${low}` : `traders LL${low} to LL${high}`;
}

/**
 * A profile that came with a shared build. A build shared before profiles had a level reads as
 * level 1, so level 1 there means it isn't known: it is left out of the text, and the flea market
 * the author said they had is not locked by it.
 */
export function authorsProfile(profile: PlayerProfile): { gate: PlayerProfile; text: string } {
  if (profile.level > 1) return { gate: profile, text: profileText(profile) };
  return {
    gate: profile.flea ? { ...profile, level: FLEA_UNLOCK_LEVEL } : profile,
    text: tradersText(profile),
  };
}

/** "level 26, traders LL2", for the middle of a sentence. */
export function profileText(profile: Pick<PlayerProfile, "level" | "traders">): string {
  return `level ${profile.level}, ${tradersText(profile)}`;
}
