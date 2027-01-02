import { describe, expect, it } from "vitest";
import { projector } from "./project.js";

describe("projector", () => {
  it("puts Customs' Dorms V-Ex where it is on the drawing", () => {
    // Upstream's position of the way out, and its place on the approved design's map.
    const { drawing, exitSpot } = projector("customs");
    expect(exitSpot({ x: 181.08, y: -0.71, z: 213.25 })).toEqual({
      u: 0.4831,
      v: 0.9606,
      floor: 0,
    });
    expect(drawing).toMatchObject({ width: 2200, height: 1108, metres: 1070 });
    expect(drawing!.floors.map(({ name, image }) => [name, image])).toEqual([
      ["Ground", "customs-0.webp"],
      ["2nd Floor", "customs-1.webp"],
      ["3rd Floor", "customs-2.webp"],
      ["4th Floor", null],
      ["Underground", "customs-4.webp"],
    ]);
  });

  it("puts the edges of what a drawing covers at its edges", () => {
    // Customs is turned half way round: its most western point is on the right.
    const { spot } = projector("customs");
    expect(spot({ x: -372, y: 0, z: -35 }).u).toBeCloseTo(1, 2);
    expect(spot({ x: 698, y: 0, z: -35 }).u).toBeCloseTo(0, 2);
  });

  it("takes the floor from the height, and from the area where a floor has one", () => {
    const { spot } = projector("customs");
    const dorms = (y: number) => spot({ x: 200, y, z: 150 }).floor;
    expect([dorms(0), dorms(2.7), dorms(5.7), dorms(6.5)]).toEqual([0, 1, 2, 2]);
    // As high, and on a hill.
    expect(spot({ x: 400, y: 4, z: 200 }).floor).toBe(0);
  });

  it("ends a floor below its top", () => {
    const { spot } = projector("factory");
    expect([-1.01, -1].map((y) => spot({ x: 0, y, z: 0 }).floor)).toEqual([3, 0]);
  });

  it("counts Shoreline's upper floors at the resort only", () => {
    const { spot } = projector("shoreline");
    expect(spot({ x: -250, y: 0, z: -100 }).floor).toBe(1);
    expect(spot({ x: -250, y: 3, z: -100 }).floor).toBe(2);
    expect(spot({ x: 200, y: 3, z: -100 }).floor).toBe(0);
  });

  it("puts a way out on the ground unless it is underground", () => {
    const { spot, exitSpot } = projector("factory");
    const office = { x: 17.83, y: 8.73, z: 39.89 };
    expect(spot(office).floor).toBe(2);
    expect(exitSpot(office).floor).toBe(0);
    expect(exitSpot({ x: 73.89, y: -3.29, z: -29.08 }).floor).toBe(3);
  });

  it("has every spot of a map without a drawing at 0", () => {
    const { drawing, spot } = projector("the-lab");
    expect(drawing).toBeNull();
    expect(spot({ x: -100, y: 5, z: -300 })).toEqual({ u: 0, v: 0, floor: 0 });
  });
});
