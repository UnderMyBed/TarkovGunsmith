// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { DEFAULT_PROFILE } from "../build-schema.js";
import { EMPTY_HIDEOUT_LOG, type HideoutLog } from "../hideout-log/log.js";
import { isHideoutSeen, setHideoutSeen, unreadableHideoutLog } from "../hideout-log/store.js";
import { readHideoutLog, setHideoutLog, useHideoutLog } from "./useHideoutLog.js";
import { clearPlayerProfile, loyaltyProfile, setPlayerProfile } from "./usePlayerProfile.js";

const KEY = "tg:hideout";
const MINE: HideoutLog = {
  version: 1,
  levels: { generator: 2, security: 1, vents: 1 },
  items: { "5c06779c86f77426e00dd782": 3 },
};
const NONE = { log: EMPTY_HIDEOUT_LOG, hasLog: false, isStored: true };

const stored = () => JSON.parse(localStorage.getItem(KEY) ?? "null") as unknown;
/** What another tab's write looks like here: the value stored, then a `storage` event. */
function fromAnotherTab(value: unknown) {
  localStorage.setItem(KEY, JSON.stringify(value));
  window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
}
const refuse = () =>
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("quota");
  });

beforeEach(() => {
  clearPlayerProfile();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the hideout", () => {
  it("is empty until something is set, and reading stores nothing", () => {
    const { result } = renderHook(() => useHideoutLog());
    expect(result.current).toEqual(NONE);
    expect(localStorage.length).toBe(0);
  });

  it("gives every reader a change, and the same object until the next", () => {
    const one = renderHook(() => useHideoutLog());
    const two = renderHook(() => useHideoutLog());
    act(() => setHideoutLog(MINE));
    expect(one.result.current).toEqual({ log: MINE, hasLog: true, isStored: true });
    expect(two.result.current).toBe(one.result.current);
    expect(readHideoutLog()).toBe(one.result.current);
    expect(stored()).toEqual(MINE);
  });

  it("is set by a level alone, or a count alone", () => {
    setHideoutLog({ ...MINE, items: {} });
    expect(readHideoutLog().hasLog).toBe(true);
    setHideoutLog({ ...MINE, levels: {} });
    expect(readHideoutLog().hasLog).toBe(true);
    setHideoutLog(EMPTY_HIDEOUT_LOG);
    expect(readHideoutLog().hasLog).toBe(false);
  });

  it("keeps no zeroes, and never more than it can be read back with", () => {
    setHideoutLog({ version: 1, levels: { vents: 0, heating: 1 }, items: { a: 0, b: 5000 } });
    const kept = { version: 1, levels: { heating: 1 }, items: { b: 999 } };
    expect(stored()).toEqual(kept);
    expect(readHideoutLog().log).toEqual(kept);
  });

  it("is left alone by the profile, and removed with it", () => {
    setHideoutLog(MINE);
    setHideoutSeen();
    expect(isHideoutSeen()).toBe(true);
    setPlayerProfile(loyaltyProfile(2, DEFAULT_PROFILE));
    expect(stored()).toEqual(MINE);
    const { result } = renderHook(() => useHideoutLog());
    act(() => clearPlayerProfile());
    expect(result.current).toEqual(NONE);
    expect(isHideoutSeen()).toBe(false);
    expect(localStorage.length).toBe(0);
  });
});

describe("an entry that can't be read", () => {
  it("is empty and left as it is until the player changes something", () => {
    localStorage.setItem(KEY, "{broken");
    expect(readHideoutLog()).toEqual(NONE);
    expect(unreadableHideoutLog()).toBe("broken");
    setPlayerProfile(DEFAULT_PROFILE);
    expect(localStorage.getItem(KEY)).toBe("{broken");
    setHideoutLog(MINE);
    expect(stored()).toEqual(MINE);
    expect(unreadableHideoutLog()).toBeNull();
  });

  it("is never written over when a later version wrote it", () => {
    const later = JSON.stringify({ version: 2, levels: { vents: 3 }, more: true });
    localStorage.setItem(KEY, later);
    expect(unreadableHideoutLog()).toBe("newer");
    setHideoutLog(MINE);
    expect(readHideoutLog()).toEqual({ log: MINE, hasLog: true, isStored: false });
    expect(localStorage.getItem(KEY)).toBe(later);
  });
});

describe("storage that refuses", () => {
  it("holds a change for the page, says so, and stores the next one it takes", () => {
    const { result } = renderHook(() => useHideoutLog());
    const full = refuse();
    act(() => setHideoutLog(MINE));
    expect(result.current).toEqual({ log: MINE, hasLog: true, isStored: false });
    full.mockRestore();
    act(() => setHideoutLog(readHideoutLog().log));
    expect(result.current).toEqual({ log: MINE, hasLog: true, isStored: true });
  });

  it("works for the page when storage can't be read at all", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    refuse();
    expect(readHideoutLog()).toEqual(NONE);
    setHideoutLog(MINE);
    expect(readHideoutLog()).toMatchObject({ log: MINE, isStored: false });
  });
});

describe("two tabs", () => {
  const theirs: HideoutLog = { version: 1, levels: { heating: 1 }, items: {} };

  it("follows the other's hideout", () => {
    const { result } = renderHook(() => useHideoutLog());
    act(() => fromAnotherTab(theirs));
    expect(result.current).toEqual({ log: theirs, hasLog: true, isStored: true });
  });

  it("drops a held change for the other tab's, with nothing reading it", () => {
    const full = refuse();
    setHideoutLog(MINE);
    full.mockRestore();
    fromAnotherTab(theirs);
    expect(readHideoutLog()).toMatchObject({ log: theirs, isStored: true });
  });

  it("reads what the other stored before any event says so", () => {
    setHideoutLog(MINE);
    localStorage.setItem(KEY, JSON.stringify(theirs));
    expect(readHideoutLog().log).toEqual(theirs);
  });
});
