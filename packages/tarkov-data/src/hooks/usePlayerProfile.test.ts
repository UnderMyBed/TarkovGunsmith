// @vitest-environment jsdom
//
// The whole file runs under jsdom now, not just the `usePlayerProfile` hook tests below —
// `parseStoredProfile` doesn't care about the environment, and splitting it into a second
// file just to get jsdom for the hook would separate two things that are about the same
// piece of behaviour.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import {
  FLEA_UNLOCK_LEVEL,
  clearPlayerProfile,
  loyaltyProfile,
  parseStoredProfile,
  readPlayerProfile,
  setPlayerProfile,
  usePlayerProfile,
} from "./usePlayerProfile.js";
import { DEFAULT_PROFILE } from "../build-schema.js";

/**
 * Rehydration guard for `localStorage["tg:player-profile"]`.
 *
 * `usePlayerProfile` falls back to `DEFAULT_PROFILE` on any parse failure and reports nothing,
 * so a schema change that makes an existing stored profile unparseable doesn't error —
 * it silently deletes the user's trader LLs and their whole completed-quest list. These
 * tests exist to make that failure mode loud at build time instead.
 */

/** Exactly what a profile written before the `level` field looked like on disk. */
const STORED_BEFORE_LEVEL = JSON.stringify({
  mode: "advanced",
  traders: {
    prapor: 4,
    therapist: 3,
    skier: 2,
    peacekeeper: 4,
    mechanic: 3,
    ragman: 2,
    jaeger: 1,
  },
  flea: true,
  completedQuests: ["gunsmith-master-part-1", "gunsmith-master-part-2", "setup"],
});

describe("parseStoredProfile", () => {
  it("rehydrates a profile stored before `level` existed without losing anything", () => {
    const profile = parseStoredProfile(STORED_BEFORE_LEVEL);

    // Seeded from the stored `flea: true`, NOT the schema default of 1. That stored flag is
    // the user's own prior assertion that they had flea access, and `{ flea: true, level: 1 }`
    // is a state the game cannot produce — read as a real gate it removes 89 of 147 reachable
    // weapons and 682 of 1,602 mods from the pickers with no explanation. See `seedLegacyLevel`.
    expect(profile.level).toBe(20);
    expect(profile.mode).toBe("advanced");
    expect(profile.flea).toBe(true);
    expect(profile.traders).toEqual({
      prapor: 4,
      therapist: 3,
      skier: 2,
      peacekeeper: 4,
      mechanic: 3,
      ragman: 2,
      jaeger: 1,
    });
    expect(profile.completedQuests).toEqual([
      "gunsmith-master-part-1",
      "gunsmith-master-part-2",
      "setup",
    ]);
  });

  it("does not silently reset to DEFAULT_PROFILE on a level-less stored value", () => {
    // The precise failure this file exists to catch: falling back here means the user's
    // LL4 Prapor and 3 completed quests are gone, with nothing shown to them.
    expect(parseStoredProfile(STORED_BEFORE_LEVEL)).not.toEqual(DEFAULT_PROFILE);
  });

  it("does not seed a level for a stored profile without flea access", () => {
    // The seed exists to preserve a `flea: true` assertion. Without one there is nothing to
    // preserve, so the schema default stands and the profile stays maximally restrictive.
    const stored = JSON.stringify({ ...DEFAULT_PROFILE, flea: false });
    expect(parseStoredProfile(stored).level).toBe(1);
  });

  it("never overrides a level the user actually stored", () => {
    // Seeding is strictly for profiles predating the field. An explicit level wins even when
    // it contradicts `flea` — the user's own edit is not ours to second-guess.
    const stored = JSON.stringify({ ...DEFAULT_PROFILE, flea: true, level: 3 });
    expect(parseStoredProfile(stored).level).toBe(3);
  });

  it("round-trips a profile that already carries a level", () => {
    const stored = JSON.stringify({ ...DEFAULT_PROFILE, level: 42, flea: true });
    expect(parseStoredProfile(stored).level).toBe(42);
  });

  it("keeps a stored profile with 300 completed quests, as a TarkovTracker sync once wrote", () => {
    const completedQuests = Array.from({ length: 300 }, (_, i) => `quest-${String(i)}`);
    const stored = JSON.stringify({
      ...DEFAULT_PROFILE,
      mode: "advanced",
      traders: { ...DEFAULT_PROFILE.traders, mechanic: 4 },
      level: 40,
      completedQuests,
    });
    const profile = parseStoredProfile(stored);
    expect(profile.completedQuests).toEqual(completedQuests);
    expect(profile.traders.mechanic).toBe(4);
    expect(profile.level).toBe(40);
  });

  it("falls back to DEFAULT_PROFILE when nothing is stored", () => {
    expect(parseStoredProfile(null)).toEqual(DEFAULT_PROFILE);
    expect(parseStoredProfile("")).toEqual(DEFAULT_PROFILE);
  });

  it("falls back to DEFAULT_PROFILE on malformed JSON", () => {
    expect(parseStoredProfile("{not json")).toEqual(DEFAULT_PROFILE);
  });

  it("falls back to DEFAULT_PROFILE on a structurally invalid profile", () => {
    expect(parseStoredProfile(JSON.stringify({ mode: "basic" }))).toEqual(DEFAULT_PROFILE);
  });

  it("falls back to DEFAULT_PROFILE on an out-of-range level", () => {
    const stored = JSON.stringify({ ...DEFAULT_PROFILE, level: 500 });
    expect(parseStoredProfile(stored)).toEqual(DEFAULT_PROFILE);
  });
});

const STORAGE_KEY = "tg:player-profile";

describe("usePlayerProfile", () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearPlayerProfile();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const LL4 = loyaltyProfile(4, DEFAULT_PROFILE);

  /** What another tab's write looks like here: the value stored, then a `storage` event. */
  function fromAnotherTab(key: string | null, value: string | null) {
    if (key === null) window.localStorage.clear();
    else if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
    window.dispatchEvent(new StorageEvent("storage", { key, newValue: value }));
  }

  it("unlocks everything while no profile is set, and stores nothing", () => {
    const { result } = renderHook(() => usePlayerProfile());
    expect(result.current).toEqual({
      profile: DEFAULT_PROFILE,
      hasProfile: false,
      gate: null,
      isStored: true,
    });
    expect(window.localStorage.length).toBe(0);
  });

  it("reads a stored profile, which then gates what can be bought", () => {
    window.localStorage.setItem(STORAGE_KEY, STORED_BEFORE_LEVEL);
    const { result } = renderHook(() => usePlayerProfile());
    expect(result.current.hasProfile).toBe(true);
    expect(result.current.gate).toBe(result.current.profile);
    expect(result.current.profile).toEqual(parseStoredProfile(STORED_BEFORE_LEVEL));
  });

  it("counts a stored profile that does not parse as none", () => {
    window.localStorage.setItem(STORAGE_KEY, "{not json");
    expect(readPlayerProfile()).toMatchObject({ hasProfile: false, gate: null });
    window.localStorage.setItem(STORAGE_KEY, "{}");
    expect(readPlayerProfile()).toMatchObject({ hasProfile: false, gate: null });
  });

  it("gives every reader a change at once, and keeps it", () => {
    const header = renderHook(() => usePlayerProfile());
    const page = renderHook(() => usePlayerProfile());
    act(() => setPlayerProfile(LL4));
    expect(header.result.current.gate).toEqual(LL4);
    expect(page.result.current).toBe(header.result.current);
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)!)).toEqual(LL4);

    act(() => clearPlayerProfile());
    expect(header.result.current).toEqual({
      profile: DEFAULT_PROFILE,
      hasProfile: false,
      gate: null,
      isStored: true,
    });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("holds a profile the browser refuses to store until the next one it takes", () => {
    const { result } = renderHook(() => usePlayerProfile());
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    act(() => setPlayerProfile(LL4));
    expect(result.current).toMatchObject({ gate: LL4, isStored: false });
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();

    setItem.mockRestore();
    const ll2 = loyaltyProfile(2, DEFAULT_PROFILE);
    act(() => setPlayerProfile(ll2));
    expect(result.current).toMatchObject({ gate: ll2, isStored: true });
    expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY)!)).toEqual(ll2);
  });

  it("counts storage that cannot be read as no profile", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readPlayerProfile()).toMatchObject({ hasProfile: false, gate: null });
  });

  it("follows another tab's change and a storage clear, and ignores other keys", () => {
    const { result } = renderHook(() => usePlayerProfile());
    act(() => fromAnotherTab(STORAGE_KEY, JSON.stringify(LL4)));
    expect(result.current.gate).toEqual(LL4);
    const before = result.current;
    act(() => fromAnotherTab("tg:build:abc", "{}"));
    expect(result.current).toBe(before);
    act(() => fromAnotherTab(null, null));
    expect(result.current.hasProfile).toBe(false);
  });

  it("drops a held profile for another tab's when nothing is reading it", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    setPlayerProfile(LL4);
    setItem.mockRestore();
    const theirs = loyaltyProfile(2, DEFAULT_PROFILE);
    fromAnotherTab(STORAGE_KEY, JSON.stringify(theirs));
    expect(readPlayerProfile()).toMatchObject({ profile: theirs, isStored: true });
  });
});

describe("loyaltyProfile", () => {
  const ADVANCED = {
    ...DEFAULT_PROFILE,
    mode: "advanced" as const,
    completedQuests: ["setup"],
  };

  it("sets every trader to the level, with the PMC level and flea that go with it", () => {
    expect(loyaltyProfile(1, DEFAULT_PROFILE)).toEqual(DEFAULT_PROFILE);
    const ll2 = loyaltyProfile(2, DEFAULT_PROFILE);
    expect(new Set(Object.values(ll2.traders))).toEqual(new Set([2]));
    expect(ll2).toMatchObject({ level: FLEA_UNLOCK_LEVEL, flea: true });
    expect(loyaltyProfile(3, DEFAULT_PROFILE)).toMatchObject({ level: 30, flea: true });
    expect(loyaltyProfile(4, DEFAULT_PROFILE)).toMatchObject({ level: 40, flea: true });
  });

  it("keeps the profile's mode and completed quests", () => {
    const ll4 = loyaltyProfile(4, ADVANCED);
    expect(ll4.mode).toBe("advanced");
    expect(ll4.completedQuests).toEqual(["setup"]);
  });
});
