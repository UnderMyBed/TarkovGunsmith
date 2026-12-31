import { describe, expect, it } from "vitest";
import { cheapestMix } from "./mix.js";

const NO_BUILD = 1e6;
const mix = (candidates: [price: number, ...over: number[]][], limits: number) =>
  cheapestMix(
    candidates.map(([price, ...over]) => ({ price, over })),
    limits,
    NO_BUILD,
  );

describe("cheapestMix", () => {
  it("is no build at all with nothing to mix", () => {
    expect(mix([], 2)).toEqual({ price: NO_BUILD, rates: [0, 0], shares: new Map() });
  });

  it("is the cheapest candidate where the limits don't bind", () => {
    const { price, rates, shares } = mix([[300], [100], [200]], 0);
    expect(price).toBe(100);
    expect(rates).toEqual([]);
    expect(shares).toEqual(new Map([[1, 1]]));
  });

  it("mixes a cheap one over the limit with a dear one under it", () => {
    // Half of each is exactly on the limit; a unit is worth the 200 roubles that 2 units cost.
    const { price, rates, shares } = mix(
      [
        [100, 1],
        [300, -1],
      ],
      1,
    );
    expect(price).toBeCloseTo(200);
    expect(rates[0]).toBeCloseTo(100);
    expect(shares.get(0)).toBeCloseTo(0.5);
    expect(shares.get(1)).toBeCloseTo(0.5);
  });

  it("leaves a share to no build when the candidates can't meet the limits", () => {
    const { price, rates } = mix([[100, 1]], 1);
    expect(price).toBeCloseTo(NO_BUILD);
    expect(rates[0]).toBeGreaterThan(0);
  });

  it("weighs several limits, and rates one that doesn't bind at nothing", () => {
    const { price, rates } = mix(
      [
        [0, 2, -5],
        [50, -2, -5],
        [40, -1, 3],
      ],
      2,
    );
    expect(price).toBeCloseTo(25);
    expect(rates[0]).toBeCloseTo(12.5);
    expect(rates[1]).toBe(0);
  });

  it("settles where candidates tie", () => {
    const { price, shares } = mix(
      [
        [100, 0, 0],
        [100, 0, 0],
        [100, 0, 0],
      ],
      2,
    );
    expect(price).toBeCloseTo(100);
    expect([...shares.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(1);
  });
});
