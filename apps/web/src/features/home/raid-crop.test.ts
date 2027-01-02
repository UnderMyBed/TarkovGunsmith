import { describe, expect, it } from "vitest";
import { cropMap, type RaidPlace } from "./raid-crop.js";

const place = (u: number, v: number, ...quests: number[]): RaidPlace => ({ u, v, quests });
const WIDE = { width: 2000, height: 1000 };

describe("cropMap", () => {
  it("shows a fair part of the map around one place", () => {
    const { aspect, width, left, top, pins } = cropMap(WIDE, [place(0.5, 0.5, 1)]);
    expect(aspect).toBe(1.6);
    // 0.48 of the width, which is 0.3 of it high.
    expect(width).toBeCloseTo(100 / 0.48);
    expect(left).toBeCloseTo((-0.26 / 0.48) * 100);
    expect(top).toBeCloseTo((-0.1 / 0.3) * 100);
    expect(pins).toHaveLength(1);
    expect(pins[0]!.x).toBeCloseTo(50);
    expect(pins[0]!.y).toBeCloseTo(50);
    expect(pins[0]!.label).toBe("1");
  });

  it("stays within the drawing for a place at its corner", () => {
    const { left, top, pins } = cropMap(WIDE, [place(0, 0, 1)]);
    expect([left, top]).toEqual([-0, -0]);
    expect(pins[0]).toMatchObject({ x: 0, y: 0 });
  });

  it("centres a drawing that is less wide than the picture", () => {
    const tall = { width: 1000, height: 2000 };
    const { aspect, left, top, width } = cropMap(tall, [place(0.5, 0, 1), place(0.5, 1, 2)]);
    expect(aspect).toBe(1.2);
    expect(width).toBeLessThan(100);
    expect(left).toBeCloseTo((100 - width) / 2);
    expect(top).toBeGreaterThan(0);
  });

  it("has every place in the picture", () => {
    const places = [place(0.05, 0.1, 1), place(0.9, 0.95, 2), place(0.4, 0.3, 3)];
    for (const drawing of [WIDE, { width: 900, height: 1000 }, { width: 500, height: 1500 }]) {
      for (const { x, y } of cropMap(drawing, places).pins) {
        expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
        expect(Math.max(x, y)).toBeLessThanOrEqual(100);
      }
    }
  });

  it("makes one pin of places that would touch, with each number once and in order", () => {
    const places = [
      place(0.5, 0.5, 2),
      place(0.51, 0.5, 1),
      place(0.52, 0.5, 2),
      place(0.9, 0.5, 2),
    ];
    expect(cropMap(WIDE, places).pins.map(({ label }) => label)).toEqual(["1, 2", "2"]);
  });

  it("leaves room for a place without a number, and no pin", () => {
    const both = cropMap(WIDE, [place(0.1, 0.5, 1), place(0.9, 0.5)]);
    expect(both.pins).toHaveLength(1);
    expect(both.width).toBeCloseTo(100 / 0.94);
  });
});
