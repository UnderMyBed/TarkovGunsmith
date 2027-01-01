import { describe, expect, it } from "vitest";
import { listed, plural, questNames, upperFirst } from "./words.js";

describe("listed", () => {
  it("joins with commas and a last word", () => {
    expect(listed([])).toBe("");
    expect(listed(["A"])).toBe("A");
    expect(listed(["A", "B"])).toBe("A and B");
    expect(listed(["A", "B", "C"], 3)).toBe("A, B and C");
    expect(listed(["A", "B", "C"], 3, "or")).toBe("A, B or C");
  });

  it("counts what is past the limit, and never says more than the limit's worth", () => {
    expect(listed(["A", "B", "C"], 2)).toBe("A and 2 more");
    expect(listed(["A", "B", "C", "D", "E"], 3)).toBe("A, B and 3 more");
  });
});

it("quotes quest names", () => {
  expect(questNames([{ name: "Debut" }, { name: "Setup" }])).toBe("“Debut” and “Setup”");
});

it("counts things", () => {
  expect([plural(0, "quest"), plural(1, "quest"), plural(1200, "quest")]).toEqual([
    "0 quests",
    "1 quest",
    "1,200 quests",
  ]);
});

it("raises the first letter only", () => {
  expect([upperFirst("level 5 PMC"), upperFirst("")]).toEqual(["Level 5 PMC", ""]);
});
