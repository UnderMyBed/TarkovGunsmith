// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { moveDrafts } from "./move-drafts.js";
import { readSavedBuilds, saveEdit } from "./saved-builds.js";

/** A draft exactly as the old Builder stored it. */
const draft = (name: string, writtenAt: number, more: object = {}) =>
  JSON.stringify({
    draft: 1,
    writtenAt,
    build: {
      version: 6,
      weaponId: "w-m4a1",
      attachments: { mod_muzzle: "muzzle" },
      orphaned: ["gone"],
      createdAt: "2026-10-16T00:00:00.000Z",
      name,
    },
    ...more,
  });
const BOUGHT = { weaponId: "w-m4a1", presetId: "p", gun: true, parts: { muzzle: 1 } };

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("moving the old Builder's drafts", () => {
  it("makes a build of the one in progress and of each edited shared build, then clears them", () => {
    localStorage.setItem("tg:builder-draft", draft("Mine", 20, { bought: BOUGHT }));
    localStorage.setItem("tg:builder-draft:abcd1234", draft("Theirs", 10));
    localStorage.setItem("tg:builder-draft:efgh5678", draft("Third", 30));
    localStorage.setItem("tg:builder-mode", "theorycraft");
    localStorage.setItem("tg:player-profile", "{}");
    moveDrafts();

    const { builds } = readSavedBuilds();
    expect(builds.map((b) => [b.build.version !== 1 && "name" in b.build && b.build.name])).toEqual(
      [["Third"], ["Mine"], ["Theirs"]],
    );
    expect(builds[1]).toMatchObject({
      updatedAt: 20,
      build: { attachments: { mod_muzzle: "muzzle" }, orphaned: ["gone"] },
      bought: BOUGHT,
      locked: [],
      aside: [],
    });
    expect(Object.keys(localStorage).filter((k) => k.startsWith("tg:builder"))).toEqual([]);
    expect(localStorage.getItem("tg:player-profile")).toBe("{}");
  });

  it("reads a draft of an older build version", () => {
    const old = JSON.parse(draft("", 5)) as { build: Record<string, unknown> };
    old.build = { ...old.build, version: 2 };
    delete old.build["name"];
    localStorage.setItem("tg:builder-draft", JSON.stringify(old));
    moveDrafts();
    expect(readSavedBuilds().builds[0]?.build).toMatchObject({ version: 2, weaponId: "w-m4a1" });
  });

  it("leaves a draft it can't read, or can't store the build of, where it is", () => {
    localStorage.setItem("tg:builder-draft", "{oops");
    localStorage.setItem("tg:builder-draft:abcd1234", draft("Theirs", 10));
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    moveDrafts();
    expect(localStorage.length).toBe(2);
    setItem.mockRestore();
    moveDrafts();
    expect(readSavedBuilds().builds).toHaveLength(1);
    expect(localStorage.getItem("tg:builder-draft")).toBe("{oops");
  });

  it("never writes over a build it already made", () => {
    const raw = draft("Mine", 20);
    localStorage.setItem("tg:builder-draft", raw);
    moveDrafts();
    const made = readSavedBuilds().builds[0]!;
    saveEdit(made.id, {
      weaponId: "w-m4a1",
      attachments: {},
      orphaned: [],
      name: "Edited since",
      description: "",
      locked: [],
      aside: [],
      bought: null,
    });
    localStorage.setItem("tg:builder-draft", raw);
    moveDrafts();
    expect(readSavedBuilds().builds).toHaveLength(1);
    expect(readSavedBuilds().builds[0]?.build).toMatchObject({ name: "Edited since" });
  });

  it("does nothing when storage can't be read", () => {
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => moveDrafts()).not.toThrow();
  });
});
