// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { COMPLETED_QUESTS_CAP, DEFAULT_PROFILE, type PlayerProfile } from "../build-schema.js";
import { isQuestLogHeld, unreadableQuestLog } from "../quest-log/store.js";
import {
  clearPlayerProfile,
  loyaltyProfile,
  readPlayerProfile,
  setPlayerProfile,
  usePlayerProfile,
} from "./usePlayerProfile.js";
import {
  readQuestProgress,
  setQuestProgress,
  useQuestProgress,
  type QuestProgress,
} from "./useQuestProgress.js";

const LOG_KEY = "tg:quest-log";
const PROFILE_KEY = "tg:player-profile";
const NONE: QuestProgress = { faction: null, active: [], failed: [], progress: {}, done: [] };
const MINE: QuestProgress = {
  faction: "USEC",
  active: ["debut", "shortage"],
  failed: ["chemical-part-4"],
  progress: { "5979fc9286f77426d702a0f5": 2 },
  done: ["first-in-line"],
};
const LL2 = loyaltyProfile(2, DEFAULT_PROFILE);

const stored = (key: string) => JSON.parse(localStorage.getItem(key) ?? "null") as unknown;
const now = () => readQuestProgress().progress;
const change = (to: Partial<QuestProgress>) => setQuestProgress({ ...now(), ...to });

/** What another tab's write looks like here: the value stored, then a `storage` event. */
function fromAnotherTab(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value));
  window.dispatchEvent(new StorageEvent("storage", { key }));
}
/** Storage that refuses writes to one key, or to all of them. */
function refuse(key?: string) {
  const real = Storage.prototype.setItem.bind(localStorage);
  return vi.spyOn(Storage.prototype, "setItem").mockImplementation((to, value) => {
    if (key === undefined || to === key) throw new Error("quota");
    real(to, value);
  });
}

beforeEach(() => {
  clearPlayerProfile();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("with no profile", () => {
  it("is empty, and reading stores nothing", () => {
    const { result } = renderHook(() => useQuestProgress());
    expect(result.current).toEqual({ progress: NONE, isStored: true });
    expect(localStorage.length).toBe(0);
  });

  it("holds finished quests in the log, and never makes a profile for them", () => {
    setQuestProgress(MINE);
    expect(now()).toEqual(MINE);
    const { done, ...log } = MINE;
    expect(stored(LOG_KEY)).toEqual({ version: 1, ...log, heldDone: done });
    expect(stored(PROFILE_KEY)).toBeNull();
    expect(readPlayerProfile()).toMatchObject({ hasProfile: false, gate: null });
  });

  it("gives every reader the change, and the same object until the next", () => {
    const one = renderHook(() => useQuestProgress());
    const two = renderHook(() => useQuestProgress());
    act(() => setQuestProgress(MINE));
    expect(one.result.current.progress).toEqual(MINE);
    expect(two.result.current).toBe(one.result.current);
    expect(readQuestProgress()).toBe(one.result.current);
  });
});

describe("with a profile", () => {
  it.each(["basic", "advanced"] as const)("keeps finished quests in a %s one", (mode) => {
    setPlayerProfile({ ...LL2, mode, completedQuests: ["debut"] });
    expect(now().done).toEqual(["debut"]);
    change({ done: ["debut", "shortage"] });
    expect(stored(PROFILE_KEY)).toEqual({ ...LL2, mode, completedQuests: ["debut", "shortage"] });
    expect(stored(LOG_KEY)).toMatchObject({ heldDone: [] });
  });

  it("leaves the profile alone when no quest was finished", () => {
    setPlayerProfile({ ...LL2, completedQuests: ["shortage"] });
    const before = localStorage.getItem(PROFILE_KEY);
    change({ active: ["debut"], progress: { a: 1 } });
    expect(localStorage.getItem(PROFILE_KEY)).toBe(before);
  });

  it("puts a quest taken back out of the profile", () => {
    setPlayerProfile({ ...LL2, completedQuests: ["debut", "shortage"] });
    change({ done: ["shortage"], active: ["debut"] });
    expect(readPlayerProfile().profile.completedQuests).toEqual(["shortage"]);
  });

  it("never stores more finished quests than a profile can be read back with", () => {
    setPlayerProfile({ ...LL2, level: 33 });
    const many = Array.from({ length: COMPLETED_QUESTS_CAP + 50 }, (_, i) => `q${i}`);
    change({ done: many });
    expect(readPlayerProfile()).toMatchObject({ hasProfile: true, profile: { level: 33 } });
    expect(now().done).toEqual(many.slice(-COMPLETED_QUESTS_CAP));

    clearPlayerProfile();
    change({ done: many });
    expect(now().done).toHaveLength(many.length);
    setPlayerProfile({ ...LL2, completedQuests: ["debut"] });
    expect(readPlayerProfile().hasProfile).toBe(true);
    expect(readPlayerProfile().profile.completedQuests).toHaveLength(COMPLETED_QUESTS_CAP);
  });
});

describe("setting the first profile", () => {
  it("moves finished quests into it, beside its own, and keeps the rest of the log", () => {
    setQuestProgress(MINE);
    setPlayerProfile({ ...LL2, completedQuests: ["saving-the-mole", "first-in-line"] });
    expect(readPlayerProfile().profile.completedQuests).toEqual([
      "saving-the-mole",
      "first-in-line",
    ]);
    expect(stored(LOG_KEY)).toMatchObject({ active: MINE.active, heldDone: [] });
    // Moved once: one taken back later stays back.
    change({ done: [] });
    setPlayerProfile({ ...readPlayerProfile().profile, level: 30 });
    expect(now()).toEqual({ ...MINE, done: [] });
  });

  it("writes no log for a player who has none", () => {
    setPlayerProfile(LL2);
    expect(stored(LOG_KEY)).toBeNull();
    expect(stored(PROFILE_KEY)).toEqual(LL2);
  });

  it("counts finished quests still held when a tab from an older version set the profile", () => {
    setQuestProgress(MINE);
    act(() => fromAnotherTab(PROFILE_KEY, { ...LL2, completedQuests: ["debut"] }));
    expect(now().done).toEqual(["debut", "first-in-line"]);
    setPlayerProfile({ ...readPlayerProfile().profile, level: 9 });
    expect(stored(PROFILE_KEY)).toMatchObject({ completedQuests: ["debut", "first-in-line"] });
  });
});

describe("removing the profile", () => {
  it("removes the quest log too", () => {
    setPlayerProfile(LL2);
    setQuestProgress(MINE);
    clearPlayerProfile();
    expect(now()).toEqual(NONE);
    expect(localStorage.length).toBe(0);
  });
});

describe("an entry that can't be read", () => {
  it("is empty and left as it is until the player changes something", () => {
    localStorage.setItem(LOG_KEY, "{broken");
    expect(readQuestProgress()).toEqual({ progress: NONE, isStored: true });
    setPlayerProfile(LL2);
    expect(localStorage.getItem(LOG_KEY)).toBe("{broken");
    change({ active: ["debut"] });
    expect(stored(LOG_KEY)).toMatchObject({ version: 1, active: ["debut"] });
  });

  it("is never written over when a later version wrote it", () => {
    const later = JSON.stringify({ version: 2, active: ["debut"], more: true });
    localStorage.setItem(LOG_KEY, later);
    expect(isQuestLogHeld()).toBe(false);
    change({ active: ["shortage"] });
    expect(now().active).toEqual(["shortage"]);
    expect(readQuestProgress().isStored).toBe(false);
    expect(localStorage.getItem(LOG_KEY)).toBe(later);
    expect(isQuestLogHeld()).toBe(true);
  });

  it("still stores the profile, and what is set in it next, beside a later version's log", () => {
    setPlayerProfile({ ...LL2, completedQuests: ["debut"] });
    localStorage.setItem(LOG_KEY, '{"version":2}');
    change({ active: ["debut"], done: [] });
    expect(readPlayerProfile().isStored).toBe(true);
    setPlayerProfile({ ...readPlayerProfile().profile, level: 33 });
    expect(stored(PROFILE_KEY)).toMatchObject({ level: 33, completedQuests: [] });
    expect(readQuestProgress()).toMatchObject({ progress: { active: ["debut"] }, isStored: false });
    expect(stored(LOG_KEY)).toEqual({ version: 2 });
  });

  it("is told apart: broken, or a later version's", () => {
    expect(unreadableQuestLog()).toBeNull();
    setQuestProgress(MINE);
    expect(unreadableQuestLog()).toBeNull();
    localStorage.setItem(LOG_KEY, "{broken");
    expect(unreadableQuestLog()).toBe("broken");
    localStorage.setItem(LOG_KEY, '{"version":2}');
    expect(unreadableQuestLog()).toBe("newer");
  });

  it("does not cost the player their quests when it is the profile", () => {
    localStorage.setItem(PROFILE_KEY, "{broken");
    setQuestProgress(MINE);
    expect(localStorage.getItem(PROFILE_KEY)).toBe("{broken");
    expect(now()).toEqual(MINE);
  });
});

describe("storage that refuses", () => {
  it("holds a change for the page, says so, and stores it with the next one it takes", () => {
    const { result } = renderHook(() => useQuestProgress());
    const full = refuse();
    act(() => setQuestProgress(MINE));
    expect(result.current).toEqual({ progress: MINE, isStored: false });
    full.mockRestore();
    act(() => change({ faction: "BEAR" }));
    expect(result.current).toEqual({ progress: { ...MINE, faction: "BEAR" }, isStored: true });
  });

  it("keeps the stored finished quests when it refuses the first profile", () => {
    setQuestProgress(MINE);
    const before = localStorage.getItem(LOG_KEY);
    const full = refuse(PROFILE_KEY);
    setPlayerProfile(LL2);
    expect(now()).toEqual(MINE);
    // Nothing stored says they moved, so a reload still has them.
    expect(localStorage.getItem(LOG_KEY)).toBe(before);
    // One more finished meanwhile is held with the profile it belongs to.
    change({ done: [...MINE.done, "debut"] });
    expect(localStorage.getItem(LOG_KEY)).toBe(before);
    expect(readQuestProgress().isStored).toBe(false);

    full.mockRestore();
    setPlayerProfile({ ...readPlayerProfile().profile, level: 30 });
    expect(stored(PROFILE_KEY)).toMatchObject({ completedQuests: ["first-in-line", "debut"] });
    expect(stored(LOG_KEY)).toMatchObject({ active: MINE.active, heldDone: [] });
    expect(readQuestProgress().isStored).toBe(true);
  });

  it("works for the page when storage can't be read at all", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    refuse();
    expect(now()).toEqual(NONE);
    setQuestProgress(MINE);
    expect(readQuestProgress()).toEqual({ progress: MINE, isStored: false });
  });
});

describe("a write the browser takes only half of, and then a reload", () => {
  /** What a reload reads: what is stored, with nothing held. */
  function reload() {
    for (const key of [PROFILE_KEY, LOG_KEY]) {
      window.dispatchEvent(new StorageEvent("storage", { key }));
    }
    return now();
  }
  beforeEach(() => setPlayerProfile({ ...LL2, completedQuests: ["first-in-line"] }));

  it("has a quest finished when only the profile was stored", () => {
    change({ active: ["debut"] });
    const full = refuse(LOG_KEY);
    change({ active: [], done: ["first-in-line", "debut"] });
    full.mockRestore();
    expect(reload()).toMatchObject({ active: [], done: ["first-in-line", "debut"] });
  });

  it("has a quest still on its list when the profile was refused", () => {
    change({ active: ["debut"] });
    const full = refuse(PROFILE_KEY);
    change({ active: [], done: ["first-in-line", "debut"] });
    full.mockRestore();
    expect(reload()).toMatchObject({ active: ["debut"], done: ["first-in-line"] });
  });

  it.each([LOG_KEY, PROFILE_KEY])("never loses one put back, with %s refused", (key) => {
    const full = refuse(key);
    change({ active: ["first-in-line"], done: [] });
    expect(now()).toMatchObject({ active: ["first-in-line"], done: [] });
    expect(readQuestProgress().isStored).toBe(false);
    full.mockRestore();
    expect(reload()).toMatchObject({ active: [], done: ["first-in-line"] });
  });

  it.each([LOG_KEY, PROFILE_KEY])("loses neither of one finished and one put back: %s", (key) => {
    change({ active: ["debut"], failed: ["shortage"] });
    const full = refuse(key);
    change({ active: ["first-in-line"], failed: [], done: ["debut", "shortage"] });
    full.mockRestore();
    const { active, failed, done } = reload();
    expect([...active, ...failed, ...done].sort()).toEqual(["debut", "first-in-line", "shortage"]);
    change({ active: ["first-in-line"], failed: [], done: ["debut", "shortage"] });
    expect(reload()).toMatchObject({ active: ["first-in-line"], done: ["debut", "shortage"] });
  });
});

describe("two tabs", () => {
  it("drops a held log for the other tab's when nothing is reading it", () => {
    const full = refuse(LOG_KEY);
    setQuestProgress(MINE);
    full.mockRestore();
    const theirs = { version: 1, faction: "BEAR", active: ["crisis"], heldDone: ["debut"] };
    fromAnotherTab(LOG_KEY, theirs);
    setPlayerProfile(LL2);
    expect(now()).toMatchObject({ faction: "BEAR", active: ["crisis"], done: ["debut"] });
    expect(stored(LOG_KEY)).toMatchObject({ active: ["crisis"] });
  });

  it("drops a put-back the browser refused whole when the other tab writes the log", () => {
    setPlayerProfile({ ...LL2, completedQuests: ["debut"] });
    const header = renderHook(() => usePlayerProfile());
    const full = refuse(LOG_KEY);
    change({ active: ["debut"], done: [] });
    full.mockRestore();
    act(() => fromAnotherTab(LOG_KEY, { version: 1, active: ["crisis"] }));
    expect(header.result.current.profile.completedQuests).toEqual(["debut"]);
    change({ faction: "BEAR" });
    expect(now()).toMatchObject({ active: ["crisis"], done: ["debut"] });
    expect(stored(PROFILE_KEY)).toMatchObject({ completedQuests: ["debut"] });
  });

  it("keeps held finished quests when an older version's tab sets a profile over a refused one", () => {
    setQuestProgress(MINE);
    const full = refuse(PROFILE_KEY);
    setPlayerProfile(LL2);
    full.mockRestore();
    fromAnotherTab(PROFILE_KEY, LL2);
    expect(now().done).toEqual(MINE.done);
    change({ active: [] });
    expect(readPlayerProfile().profile.completedQuests).toEqual(MINE.done);
  });

  it("follows the other's quests and profile", () => {
    const { result } = renderHook(() => useQuestProgress());
    const header = renderHook(() => usePlayerProfile());
    act(() => fromAnotherTab(LOG_KEY, { version: 1, active: ["debut"] }));
    expect(result.current.progress).toEqual({ ...NONE, active: ["debut"] });
    const profile: PlayerProfile = { ...LL2, completedQuests: ["shortage"] };
    act(() => fromAnotherTab(PROFILE_KEY, profile));
    expect(result.current.progress.done).toEqual(["shortage"]);
    expect(header.result.current.hasProfile).toBe(true);
    act(() => {
      localStorage.clear();
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(result.current.progress).toEqual(NONE);
  });

  it("stops following once unmounted", () => {
    const { result, unmount } = renderHook(() => useQuestProgress());
    unmount();
    fromAnotherTab(LOG_KEY, { version: 1, active: ["debut"] });
    expect(result.current.progress).toEqual(NONE);
  });

  it("builds a change on what the other tab stored, before any event says so", () => {
    setQuestProgress(MINE);
    localStorage.setItem(
      LOG_KEY,
      JSON.stringify({ version: 1, active: ["theirs"], failed: ["x"] }),
    );
    change({ faction: "BEAR" });
    expect(stored(LOG_KEY)).toMatchObject({ active: ["theirs"], failed: ["x"], faction: "BEAR" });
  });
});
