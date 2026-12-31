import { describe, expect, it } from "vitest";
import { canUndo, record, startHistory, undo, UNDO_STEPS } from "./history.js";

describe("history", () => {
  it("steps back through each recorded value, then stops", () => {
    const h = record(record(startHistory("a"), "b"), "c");
    expect(undo(h).present).toBe("b");
    expect(undo(undo(h))).toEqual(startHistory("a"));
    expect(canUndo(startHistory("a"))).toBe(false);
    expect(undo(startHistory("a"))).toEqual(startHistory("a"));
  });

  it("records nothing when the value has not changed", () => {
    const h = startHistory({ n: 1 });
    expect(record(h, h.present)).toBe(h);
  });

  it(`keeps the last ${UNDO_STEPS} steps`, () => {
    let h = startHistory(0);
    for (let i = 1; i <= UNDO_STEPS + 5; i++) h = record(h, i);
    expect(h.past).toHaveLength(UNDO_STEPS);
    expect(h.past[0]).toBe(5);
  });
});
