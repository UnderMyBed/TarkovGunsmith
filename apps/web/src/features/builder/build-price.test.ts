import { describe, expect, it } from "vitest";
import type { PricedPreset } from "@tarkov/data";
import { coversOf, formatRub, pricesStatus, totalOf } from "./build-price.js";

describe("totalOf / formatRub", () => {
  it("is the total of a fully priced build, else null", () => {
    expect(totalOf({ status: "priced", totalRUB: 5, presetId: null })).toBe(5);
    expect(totalOf({ status: "unknown", knownRUB: 5, unpriced: ["a"], presetId: null })).toBeNull();
    expect(totalOf(null)).toBeNull();
    expect(formatRub(1_234_567)).toBe("₽1,234,567");
  });
});

describe("pricesStatus", () => {
  it("prefers a table in hand, then the error, else loading", () => {
    const asOf = "2026-10-17T01:50:29.000Z";
    expect(pricesStatus({ data: { asOf }, error: new Error("refresh failed") })).toEqual({
      state: "ready",
      asOf,
    });
    expect(
      pricesStatus({ data: undefined, error: new Error("json.tarkov.dev answered 503") }),
    ).toEqual({ state: "error", message: "json.tarkov.dev answered 503" });
    expect(pricesStatus({ data: undefined, error: null })).toEqual({ state: "loading" });
  });
});

describe("coversOf", () => {
  const preset = {
    id: "p",
    attachments: { a: "stock", b: "grip", c: "stock" },
  } as unknown as PricedPreset;

  it("counts the parts of the preset the build is bought as", () => {
    expect([...coversOf({ status: "priced", totalRUB: 1, presetId: "p" }, [preset])]).toEqual([
      ["stock", 2],
      ["grip", 1],
    ]);
  });

  it("is empty for the receiver, no path, or no price yet", () => {
    expect(coversOf({ status: "priced", totalRUB: 1, presetId: null }, [preset]).size).toBe(0);
    expect(coversOf({ status: "unobtainable", missing: ["w"] }, [preset]).size).toBe(0);
    expect(coversOf(null, [preset]).size).toBe(0);
    expect(coversOf({ status: "priced", totalRUB: 1, presetId: "gone" }, [preset]).size).toBe(0);
  });
});
