// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { readSides, writeSides } from "./compare-sides.js";
import { sharedBuildId } from "./side-picker.js";

const BUILD = {
  version: 6 as const,
  weaponId: "w",
  attachments: { a: "b" },
  orphaned: [],
  createdAt: "2026-12-31T00:00:00.000Z",
};
const NONE = { left: null, right: null };

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe("the two sides kept for the tab", () => {
  it("reads back what was written, as often as asked", () => {
    const sides = { left: { saved: "mine" }, right: { build: BUILD } };
    writeSides(sides);
    expect(readSides()).toEqual(sides);
    expect(readSides()).toEqual(sides);
  });

  it("is empty with nothing kept, or with something it can't read", () => {
    expect(readSides()).toEqual(NONE);
    sessionStorage.setItem("tg:compare", "{");
    expect(readSides()).toEqual(NONE);
    sessionStorage.setItem("tg:compare", "3");
    expect(readSides()).toEqual(NONE);
  });

  it("drops only the side it can't read", () => {
    sessionStorage.setItem(
      "tg:compare",
      JSON.stringify({ left: { build: { version: 99 } }, right: { saved: "mine" } }),
    );
    expect(readSides()).toEqual({ left: null, right: { saved: "mine" } });
  });

  it("does without storage the browser refuses", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(() => writeSides(NONE)).not.toThrow();
  });
});

it.each([
  ["abcd2345", "abcd2345"],
  ["  https://example.com/builder/abcd2345 ", "abcd2345"],
  ["https://example.com/builder/abcd2345/?x=1#top", "abcd2345"],
  ["/builder/abcd2345", "abcd2345"],
  ["https://example.com/builder/compare/abcd2345", null],
  ["https://example.com/builds/abcd2345", null],
  ["https://example.com/builder/ABCD2345", null],
  ["", null],
])("reads the build id in %j as %j", (text, id) => {
  expect(sharedBuildId(text)).toBe(id);
});
