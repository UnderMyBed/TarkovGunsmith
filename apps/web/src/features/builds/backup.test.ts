// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LL2_PROFILE } from "../../test/m4a1-24.js";
import { addBuilds, readBackup, writeBackup } from "./backup.js";
import { readSavedBuilds, saveEdit, type BuildEdit } from "./saved-builds.js";

const edit = (name: string, more: Partial<BuildEdit> = {}): BuildEdit => ({
  weaponId: "w-m4a1",
  attachments: { a: "1", b: "2" },
  orphaned: [],
  name,
  description: "",
  locked: ["a"],
  aside: [{ path: "c", itemId: "3", under: {} }],
  bought: null,
  ...more,
});
const names = () =>
  readSavedBuilds()
    .builds.map((b) => ("name" in b.build ? b.build.name : undefined))
    .sort();

beforeEach(() => localStorage.clear());

describe("a backup file", () => {
  it("brings the profile and every build back to an empty browser", () => {
    saveEdit("one", edit("One"), 1);
    saveEdit("two", edit("Two"), 2);
    const before = readSavedBuilds();
    const file = writeBackup(LL2_PROFILE);

    localStorage.clear();
    const backup = readBackup(file)!;
    expect(backup).toMatchObject({ profile: LL2_PROFILE, unreadable: 0 });
    expect(addBuilds(backup.builds)).toEqual({ added: 2, same: 0, refused: 0 });
    expect(readSavedBuilds()).toEqual(before);
  });

  it("says nothing about a profile when there was none", () => {
    expect(readBackup(writeBackup(null))).toEqual({ profile: null, builds: [], unreadable: 0 });
  });

  it("adds a build that differs beside the one here, once", () => {
    saveEdit("one", edit("Before"));
    const { builds } = readBackup(writeBackup(null))!;
    // The same build saved again later is still the same build.
    saveEdit("one", edit("Before", { attachments: { b: "2", a: "1" } }), 99);
    expect(addBuilds(builds)).toEqual({ added: 0, same: 1, refused: 0 });

    saveEdit("one", edit("After"));
    expect(addBuilds(builds)).toEqual({ added: 1, same: 0, refused: 0 });
    expect(addBuilds(builds)).toEqual({ added: 0, same: 1, refused: 0 });
    expect(names()).toEqual(["After", "Before"]);
  });

  it("counts builds the browser refuses to store", () => {
    saveEdit("one", edit("One"));
    const { builds } = readBackup(writeBackup(null))!;
    localStorage.clear();
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(addBuilds(builds)).toEqual({ added: 0, same: 0, refused: 1 });
    setItem.mockRestore();
  });

  it("adds a build whose tray is too long once, and refuses one with no real date", () => {
    saveEdit("one", edit("One"));
    const file = JSON.parse(writeBackup(null)) as { builds: Record<string, unknown>[] };
    const [one] = file.builds;
    localStorage.clear();
    const aside = Array.from({ length: 900 }, () => ({
      path: "p".repeat(100),
      itemId: "i",
      under: {},
    }));
    file.builds = [
      { ...one, aside },
      { ...one, id: "never", updatedAt: 1e300 },
    ];
    const { builds, unreadable } = readBackup(JSON.stringify(file))!;
    expect(unreadable).toBe(1);
    expect(addBuilds(builds)).toEqual({ added: 1, same: 0, refused: 0 });
    expect(addBuilds(builds)).toEqual({ added: 0, same: 1, refused: 0 });
    expect(readSavedBuilds()).toMatchObject({ builds: [{ id: "one" }], unreadable: 0 });
  });

  it("reads what it can of a file, and refuses one that isn't a backup", () => {
    saveEdit("one", edit("One"));
    const file = JSON.parse(writeBackup(null)) as { builds: object[] };
    file.builds.push({ id: "later", saved: 2 });
    expect(readBackup(JSON.stringify(file))).toMatchObject({
      unreadable: 1,
      builds: [{ id: "one" }],
    });
    for (const text of ["", "{}", "[1]", '{"tarkovGunsmithBackup":2}']) {
      expect(readBackup(text)).toBeNull();
    }
  });
});
