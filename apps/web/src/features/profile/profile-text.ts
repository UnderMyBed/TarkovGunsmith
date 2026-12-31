import type { PlayerProfile } from "@tarkov/data";

/** "traders LL2", or "traders LL1 to LL3" when they differ. */
export function tradersText({ traders }: Pick<PlayerProfile, "traders">): string {
  const levels = Object.values(traders);
  const low = Math.min(...levels);
  const high = Math.max(...levels);
  return low === high ? `traders LL${low}` : `traders LL${low} to LL${high}`;
}

/** "level 26, traders LL2", for the middle of a sentence. */
export function profileText(profile: Pick<PlayerProfile, "level" | "traders">): string {
  return `level ${profile.level}, ${tradersText(profile)}`;
}
