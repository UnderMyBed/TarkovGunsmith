import { useMemo } from "react";
import { usePlayerProfile, type PlayerProfile, type PriceGate } from "@tarkov/data";
import { authorsProfile, profileText } from "../profile/profile-text.js";
import type { Buyer } from "./bench/where-to-buy.js";

/** Whose profile something shared is checked against, and how its prices were found. */
export interface SharedGate {
  readonly gate: PriceGate;
  readonly who: Buyer;
  /** "Prices are the cheapest you can get at level 26, traders LL2." */
  readonly priceText: string;
}

/**
 * The reader's own profile, or the one its author attached when the reader has none. With
 * neither, everything counts as unlocked.
 */
export function useSharedGate(attached: PlayerProfile | undefined): SharedGate {
  const { profile, hasProfile } = usePlayerProfile();
  return useMemo((): SharedGate => {
    if (hasProfile) {
      const priceText = `Prices are the cheapest you can get at ${profileText(profile)}.`;
      return { gate: profile, who: "you", priceText };
    }
    if (attached !== undefined) {
      const { gate, text } = authorsProfile(attached);
      const priceText = `Prices are the cheapest at ${text}, as the author had when sharing.`;
      return { gate, who: "author", priceText };
    }
    const priceText = "Prices are the cheapest with everything unlocked.";
    return { gate: null, who: "you", priceText };
  }, [profile, hasProfile, attached]);
}
