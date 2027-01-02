import { describe, expect, it } from "vitest";
import {
  dragCamera,
  drawnSize,
  frameSpots,
  freeBox,
  homeCamera,
  isInside,
  nudgeTo,
  toFrame,
  zoomCamera,
  type Camera,
  type View,
} from "./camera.js";

const DESK: View = { aspect: 2, width: 952, height: 540, isPhone: false };
const PHONE: View = { aspect: 2, width: 390, height: 264, isPhone: true };
const WHOLE: Camera = { zoom: 1, u: 0.5, v: 0.5 };
const corners = [
  { u: 0, v: 0 },
  { u: 1, v: 1 },
];

describe("the whole map", () => {
  it("fits the frame, clear of the zoom buttons' side", () => {
    expect(homeCamera(DESK, [], [])).toEqual(WHOLE);
    const [from, to] = corners.map((corner) => toFrame(DESK, WHOLE, corner));
    expect(from!.x).toBeGreaterThanOrEqual(0);
    expect(from!.y).toBeGreaterThanOrEqual(0);
    expect(to!.x).toBeLessThan(DESK.width - 50);
    expect(to!.y).toBeLessThanOrEqual(DESK.height);
  });

  it("fills a phone's height when it is wide, around the player's places", () => {
    const home = homeCamera(PHONE, [{ u: 0.02, v: 0.5, weight: 1 }], []);
    expect(home.zoom).toBeGreaterThan(1);
    expect(home.u).toBeLessThan(0.5);
    expect(homeCamera({ ...PHONE, aspect: 1 }, [], [])).toEqual(WHOLE);
  });

  it("moves on a phone to have what is there clear of the controls", () => {
    const covered = [{ left: 326, top: 0, right: 390, bottom: 192 }];
    const spots = [
      { u: 0.9, v: 0.2, weight: 2 },
      { u: 0.5, v: 0.5, weight: 1 },
    ];
    const wide = { ...PHONE, aspect: 1.4 };
    expect(toFrame(wide, WHOLE, spots[0]!).x).toBeGreaterThan(326);
    const home = homeCamera(wide, spots, covered);
    expect(toFrame(wide, home, spots[0]!).x).toBeLessThan(326);
    // All of the map is still in the frame.
    expect(toFrame(wide, home, { u: 0, v: 0 }).x).toBeGreaterThanOrEqual(0);
  });
});

describe("zooming", () => {
  it("keeps the spot under the pointer there", () => {
    const camera = { zoom: 2, u: 0.5, v: 0.5 };
    const spot = { u: 0.55, v: 0.45 };
    const at = toFrame(DESK, camera, spot);
    const after = toFrame(DESK, zoomCamera(DESK, camera, 1.7, at), spot);
    expect(after.x).toBeCloseTo(at.x);
    expect(after.y).toBeCloseTo(at.y);
  });

  it("stops at the whole map and at 8 times", () => {
    expect(zoomCamera(DESK, WHOLE, 0.2)).toEqual(WHOLE);
    expect(zoomCamera(DESK, WHOLE, 100).zoom).toBe(8);
  });
});

describe("dragging", () => {
  const near = { zoom: 4, u: 0.5, v: 0.5 };
  it("moves the map with the pointer", () => {
    const { width } = drawnSize(DESK, 4);
    expect(dragCamera(DESK, near, { x: 100, y: 0 }).u).toBeCloseTo(0.5 - 100 / width);
  });

  it("never loses the map", () => {
    const far = dragCamera(DESK, near, { x: 1e6, y: 1e6 });
    const corner = toFrame(DESK, far, { u: 0, v: 0 });
    expect(corner.x).toBeLessThan(DESK.width / 2 + 200);
    expect(corner.y).toBeLessThan(DESK.height / 2 + 200);
  });

  it("doesn't jump when it begins past the edge", () => {
    const past = { zoom: 2, u: -0.1, v: 0.5 };
    expect(dragCamera(DESK, past, { x: 0, y: 0 })).toEqual(past);
  });
});

describe("showing what was picked", () => {
  const free = freeBox(DESK, { hasFloors: true, card: 120 });
  const seen = (
    camera: Camera,
    spots: readonly { u: number; v: number }[],
    view = DESK,
    box = free,
  ) => spots.map((spot) => isInside(toFrame(view, camera, spot), box));

  it("has all of it clear of the controls and the card", () => {
    const spots = [
      { u: 0.1, v: 0.8 },
      { u: 0.9, v: 0.05 },
    ];
    expect(seen(frameSpots(DESK, WHOLE, spots, free, 4), spots)).toEqual([true, true]);
  });

  it("goes no nearer than asked", () => {
    const one = [{ u: 0.01, v: 0.99 }];
    const camera = frameSpots(DESK, WHOLE, one, free, 2.2);
    expect(camera.zoom).toBe(2.2);
    expect(seen(camera, one)).toEqual([true]);
    expect(frameSpots(DESK, WHOLE, [], free, 4)).toBe(WHOLE);
  });

  it("works on a phone, where the card is under the map", () => {
    const box = freeBox(PHONE, { hasFloors: true, card: 120 });
    const spots = [
      { u: 0.1, v: 0.1 },
      { u: 0.8, v: 0.9 },
    ];
    expect(seen(frameSpots(PHONE, WHOLE, spots, box, 4), spots, PHONE, box)).toEqual([true, true]);
  });

  it("moves a mark out from under the card, and nothing else", () => {
    const camera = { zoom: 2, u: 0.5, v: 0.5 };
    expect(nudgeTo(DESK, camera, { u: 0.5, v: 0.5 }, free)).toEqual(camera);
    const hidden = { u: 0.3, v: 0.75 };
    expect(seen(camera, [hidden])).toEqual([false]);
    const after = nudgeTo(DESK, camera, hidden, free);
    expect(after.zoom).toBe(2);
    expect(
      isInside(toFrame(DESK, after, hidden), {
        ...free,
        left: free.left - 1,
        bottom: free.bottom + 1,
      }),
    ).toBe(true);
  });
});
