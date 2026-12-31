import { describe, expect, it } from "vitest";
import { direction, formatDelta, oneDecimal, signedPercent } from "./figures.js";

it.each([
  [16, "+16%"],
  [-10.25, "−10.3%"],
  [0.04, "0%"],
  [-0.04, "0%"],
])("writes %d as %s", (percent, text) => {
  expect(signedPercent(percent)).toBe(text);
});

describe("stat formatting", () => {
  it("rounds to one decimal and drops a trailing .0", () => {
    expect(oneDecimal(119)).toBe("119");
    expect(oneDecimal(60.0905)).toBe("60.1");
    expect(oneDecimal(224.41000000001)).toBe("224.4");
  });

  it("signs a delta with a true minus, blank under rounding noise", () => {
    expect(formatDelta(7, 0)).toBe("+7");
    expect(formatDelta(-48, 0)).toBe("−48");
    expect(formatDelta(1.3555, 2)).toBe("+1.36");
    expect(formatDelta(0.001, 2)).toBe("");
    expect(formatDelta(0.5, 2)).toBe("+0.50");
  });

  it("formats an ergonomics delta as the values are, so a rounded +0 never shows", () => {
    expect(formatDelta(7, 1, true)).toBe("+7");
    expect(formatDelta(-0.5, 1, true)).toBe("−0.5");
    expect(formatDelta(0.3999, 1, true)).toBe("+0.4");
    expect(formatDelta(0.049, 1, true)).toBe("");
    expect(formatDelta(-0.04, 1, true)).toBe("");
  });

  it("calls a change better or worse by which way the stat runs", () => {
    expect(direction(5, false)).toBe("better");
    expect(direction(5, true)).toBe("worse");
    expect(direction(-5, true)).toBe("better");
    expect(direction(0, true)).toBeNull();
  });
});
