// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createBuild,
  onChangedElsewhere,
  readSavedBuild,
  readSavedBuilds,
  removeBuild,
  saveEdit,
  useSavedBuilds,
  type BuildEdit,
} from "./saved-builds.js";

const EDIT: BuildEdit = {
  weaponId: "w-m4a1",
  attachments: { mod_handguard: "hg", "mod_handguard/mod_foregrip": "grip" },
  orphaned: ["gone"],
  name: "Night raid",
  description: "",
  locked: ["mod_handguard"],
  aside: [{ path: "mod_stock", itemId: "stock", under: { mod_pad: "pad" } }],
  bought: { weaponId: "w-m4a1", presetId: null, gun: true, parts: { hg: 1 } },
};

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

/** Another tab's write, as this one sees it. */
function elsewhere(key: string | null) {
  window.dispatchEvent(new StorageEvent("storage", { key }));
}

describe("a saved build", () => {
  it("comes back with its parts, name, locks, set-aside parts and ticks", () => {
    expect(saveEdit("a", EDIT, Date.UTC(2026, 11, 30))).toBe(true);
    expect(readSavedBuild("a")).toEqual({
      id: "a",
      updatedAt: Date.UTC(2026, 11, 30),
      build: {
        version: 6,
        weaponId: "w-m4a1",
        attachments: EDIT.attachments,
        orphaned: ["gone"],
        createdAt: "2026-12-30T00:00:00.000Z",
        name: "Night raid",
      },
      locked: EDIT.locked,
      aside: EDIT.aside,
      bought: EDIT.bought,
    });
  });

  it("keeps more parts without a place than a share link may carry", () => {
    const orphaned = Array.from({ length: 100 }, (_, i) => `gone-${i}`);
    saveEdit("a", { ...EDIT, orphaned });
    expect(readSavedBuild("a")?.build).toMatchObject({ orphaned });
  });

  it("is still read when only its locks, tray or ticks can't be", () => {
    saveEdit("a", EDIT);
    const stored = JSON.parse(localStorage.getItem("tg:build:a")!) as Record<string, unknown>;
    localStorage.setItem(
      "tg:build:a",
      JSON.stringify({ ...stored, locked: 4, aside: [{}], bought: { gun: "yes" } }),
    );
    expect(readSavedBuild("a")).toMatchObject({
      build: { attachments: EDIT.attachments },
      locked: [],
      aside: [],
      bought: null,
    });
  });

  it("lets go of the oldest set-aside parts before it is too long to be read back", () => {
    const under = Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [`mod_rail/mod_mount_${i}`, "5a32808386f774764a3226d9"]),
    );
    const aside = Array.from({ length: 200 }, (_, i) => ({ path: `p${i}`, itemId: "i", under }));
    expect(saveEdit("a", { ...EDIT, aside })).toBe(true);
    const saved = readSavedBuild("a");
    expect(saved?.build).toMatchObject({ attachments: EDIT.attachments });
    expect(saved?.aside.length).toBeGreaterThan(20);
    expect(saved?.aside).toEqual(aside.slice(0, saved?.aside.length));
  });

  it("isn't stored when it couldn't be read back", () => {
    const orphaned = Array.from({ length: 300 }, (_, i) => `gone-${i}`);
    expect(saveEdit("a", { ...EDIT, orphaned })).toBe(false);
    expect(localStorage).toHaveLength(0);
  });

  it("says so when the browser refuses to store it", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(saveEdit("a", EDIT)).toBe(false);
    expect(createBuild({ weaponId: "w", attachments: {} })).toBeNull();
  });
});

describe("the list of builds", () => {
  it("puts the last changed first, and follows every change", () => {
    const { result } = renderHook(() => useSavedBuilds());
    expect(result.current).toEqual({ builds: [], unreadable: 0 });

    act(() => {
      saveEdit("old", EDIT, 1);
      saveEdit("new", EDIT, 2);
    });
    expect(result.current.builds.map((b) => b.id)).toEqual(["new", "old"]);
    act(() => void saveEdit("old", EDIT, 3));
    expect(result.current.builds.map((b) => b.id)).toEqual(["old", "new"]);
    act(() => removeBuild("old"));
    expect(result.current.builds.map((b) => b.id)).toEqual(["new"]);

    act(() => {
      localStorage.removeItem("tg:build:new");
      elsewhere("tg:build:new");
    });
    expect(result.current.builds).toEqual([]);
  });

  it("counts what it can't read and leaves it stored, and ignores other keys", () => {
    localStorage.setItem("tg:build:later", JSON.stringify({ saved: 2 }));
    localStorage.setItem("tg:build:broken", "{");
    localStorage.setItem("tg:build:huge", " ".repeat(70_000));
    localStorage.setItem("tg:player-profile", "{}");
    saveEdit("a", EDIT);
    const { builds, unreadable } = readSavedBuilds();
    expect(builds.map((b) => b.id)).toEqual(["a"]);
    expect(unreadable).toBe(3);
    expect(localStorage.getItem("tg:build:later")).not.toBeNull();
  });

  it("is empty when storage can't be read", () => {
    vi.spyOn(Storage.prototype, "key").mockImplementation(() => {
      throw new Error("blocked");
    });
    saveEdit("a", EDIT);
    expect(readSavedBuilds()).toEqual({ builds: [], unreadable: 0 });
  });
});

describe("a build open in two tabs", () => {
  it("tells an editor when another tab changes or removes it, and not about others", () => {
    const heard = vi.fn();
    const stop = onChangedElsewhere("a", heard);
    saveEdit("a", EDIT);
    elsewhere("tg:build:b");
    expect(heard).not.toHaveBeenCalled();
    elsewhere("tg:build:a");
    elsewhere(null);
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    elsewhere("tg:build:a");
    expect(heard).toHaveBeenCalledTimes(2);
  });
});
