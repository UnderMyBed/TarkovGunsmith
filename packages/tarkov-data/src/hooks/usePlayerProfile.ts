import { useSyncExternalStore } from "react";
import { PlayerProfile, DEFAULT_PROFILE } from "../build-schema.js";
import type { PriceGate } from "../item-availability.js";

const STORAGE_KEY = "tg:player-profile";

/**
 * Parse one raw localStorage string into a profile, falling back to `DEFAULT_PROFILE`
 * on anything unreadable.
 *
 * Split out of the hook so the fallback is directly testable in a node environment.
 * That fallback is the project's sharpest silent-data-loss edge: it swallows the parse
 * error and returns defaults, so any newly-required field on `PlayerProfile` would wipe
 * every stored profile — trader LLs and the whole completed-quest list — with no error
 * surfaced anywhere. New fields must carry a `.default()`; see `PlayerProfile.level`.
 */
export function parseStoredProfile(raw: string | null): PlayerProfile {
  if (raw === null || raw === "") return DEFAULT_PROFILE;
  try {
    const parsed: unknown = JSON.parse(raw);
    const profile = PlayerProfile.parse(parsed);
    return seedLegacyLevel(parsed, profile);
  } catch {
    return DEFAULT_PROFILE;
  }
}

/**
 * Minimum PMC level that makes `flea: true` coherent.
 *
 * Mirrors the threshold `tarkovtracker/mapping.ts` uses to derive `flea` from a real level.
 * Both are unverified against the live game and should move together if either moves.
 */
export const FLEA_UNLOCK_LEVEL = 20;

/**
 * Carry a pre-`level` profile's own assertion forward instead of contradicting it.
 *
 * `PlayerProfile.level` defaults to 1 so a stored profile written before the field existed
 * still parses — that default is what stops a silent wipe. But a stored `flea: true` IS the
 * user's prior assertion that they had flea access, and `{ flea: true, level: 1 }` is a state
 * the game cannot produce. Left alone it is read as a real gate: measured against the live
 * document it removes 89 of 147 reachable weapons and 682 of 1,602 mods from what the
 * player can buy, with no error and no explanation, and the optimizer drops locked mods from its
 * search space.
 *
 * So when the stored JSON predates the field (`level` absent) and claims flea access, seed
 * the minimum level consistent with that claim. That is a translation of what the user
 * already told us, not an invention: seeding the *minimum* deliberately leaves items gated
 * above it locked, which is the gate doing its job, and the profile editor's level control
 * corrects it in one edit.
 *
 * Deliberately scoped to `parseStoredProfile`, which only ever sees the user's OWN profile.
 * A `profileSnapshot` embedded in someone else's shared build gets no such treatment — there
 * the level really is unknown, and inventing one would be asserting something about a
 * stranger's account.
 */
function seedLegacyLevel(raw: unknown, profile: PlayerProfile): PlayerProfile {
  const hasStoredLevel =
    typeof raw === "object" && raw !== null && "level" in (raw as Record<string, unknown>);
  if (hasStoredLevel || !profile.flea) return profile;
  return { ...profile, level: FLEA_UNLOCK_LEVEL };
}

/** Whether `raw` is a profile the user set: present, and one that parses. */
export function isStoredProfile(raw: string | null): boolean {
  if (raw === null || raw === "") return false;
  try {
    return PlayerProfile.safeParse(JSON.parse(raw)).success;
  } catch {
    return false;
  }
}

/** A trader loyalty level the one-click profiles set. */
export type LoyaltyLevel = 1 | 2 | 3 | 4;

/** PMC level and flea access for each one-click loyalty profile. */
const LOYALTY_PROFILE: Record<LoyaltyLevel, { level: number; flea: boolean }> = {
  1: { level: 1, flea: false },
  2: { level: FLEA_UNLOCK_LEVEL, flea: true },
  3: { level: 30, flea: true },
  4: { level: 40, flea: true },
};

/**
 * `base` with every trader at `ll`, and the PMC level and flea access that go with it. The
 * profile's mode (basic or advanced) and its completed quests are kept.
 */
export function loyaltyProfile(ll: LoyaltyLevel, base: PlayerProfile): PlayerProfile {
  return {
    ...base,
    traders: {
      prapor: ll,
      therapist: ll,
      skier: ll,
      peacekeeper: ll,
      mechanic: ll,
      ragman: ll,
      jaeger: ll,
    },
    ...LOYALTY_PROFILE[ll],
  };
}

/** The player's profile as every page reads it. */
export interface PlayerProfileState {
  readonly profile: PlayerProfile;
  /**
   * Whether the player has set a profile, now or on an earlier visit. Until they have,
   * {@link profile} is `DEFAULT_PROFILE` and nothing of theirs is at stake.
   */
  readonly hasProfile: boolean;
  /**
   * Whose gates apply to what can be bought: the profile, or `null` with none set, which counts
   * everything as unlocked.
   */
  readonly gate: PriceGate;
  /**
   * Whether the browser has it as it is here. `false` when it refused the last change, its storage
   * being full or off: that change lasts only as long as the page is open.
   */
  readonly isStored: boolean;
}

/** A write the browser refused (storage full or off), held for as long as the page is open. */
let unsaved: { readonly raw: string | null } | null = null;
let cached: { readonly raw: string | null; readonly state: PlayerProfileState } | null = null;
const listeners = new Set<() => void>();

function storedRaw(): string | null {
  if (unsaved !== null) return unsaved.raw;
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    // localStorage itself threw (disabled, or blocked by policy).
    return null;
  }
}

/** The profile as stored now. The same object until what is stored changes. */
export function readPlayerProfile(): PlayerProfileState {
  const raw = storedRaw();
  const isStored = unsaved === null;
  if (cached !== null && cached.raw === raw && cached.state.isStored === isStored) {
    return cached.state;
  }
  const profile = parseStoredProfile(raw);
  const hasProfile = isStoredProfile(raw);
  cached = { raw, state: { profile, hasProfile, gate: hasProfile ? profile : null, isStored } };
  return cached.state;
}

function write(raw: string | null): void {
  try {
    if (raw === null) window.localStorage.removeItem(STORAGE_KEY);
    else window.localStorage.setItem(STORAGE_KEY, raw);
    unsaved = null;
  } catch {
    unsaved = { raw };
  }
  for (const listener of listeners) listener();
}

/** Set the player's profile. Every page and the header follow at once. */
export function setPlayerProfile(next: PlayerProfile): void {
  write(JSON.stringify(next));
}

/** Forget the player's profile: everything counts as unlocked again. */
export function clearPlayerProfile(): void {
  write(null);
}

function subscribe(listener: () => void): () => void {
  // Another tab setting the profile writes the same key; the event fires only in tabs that did
  // not write.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== STORAGE_KEY) return;
    unsaved = null;
    listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * The player's profile, backed by `localStorage["tg:player-profile"]`. One store for the page:
 * a change made through {@link setPlayerProfile} reaches every component that reads it, and one
 * made in another tab does too. A stored value that does not parse counts as no profile.
 */
export function usePlayerProfile(): PlayerProfileState {
  return useSyncExternalStore(subscribe, readPlayerProfile);
}
