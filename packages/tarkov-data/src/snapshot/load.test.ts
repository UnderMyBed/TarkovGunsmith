import { describe, expect, it } from "vitest";
import { fixtureSnapshot } from "../__test-utils__/fixture-snapshot.js";
import {
  parseBuilderPrices,
  parseBuilderSnapshot,
  retrySnapshotLoad,
  SnapshotVersionError,
} from "./load.js";
import { packSnapshot } from "./packed.js";

const roundTrip = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

describe("parseBuilderSnapshot", () => {
  it("accepts a generated snapshot as served", async () => {
    const { snapshot } = await fixtureSnapshot();
    expect(parseBuilderSnapshot(roundTrip(packSnapshot(snapshot)))).toEqual(snapshot);
  });

  it("refuses a snapshot of another version with the reload message", async () => {
    const served = packSnapshot((await fixtureSnapshot()).snapshot);
    const run = () => parseBuilderSnapshot({ ...served, schema: 999 });
    expect(run).toThrow(SnapshotVersionError);
    expect(run).toThrow("Game data was updated. Reload the page.");
    try {
      run();
    } catch (error) {
      expect((error as SnapshotVersionError).found).toBe(999);
    }
  });

  it("refuses anything that is not a snapshot", async () => {
    const served = packSnapshot((await fixtureSnapshot()).snapshot);
    expect(() => parseBuilderSnapshot(null)).toThrow(/not a JSON object/);
    expect(() => parseBuilderSnapshot([])).toThrow(/not a JSON object/);
    expect(() => parseBuilderSnapshot({ ...served, source: "elsewhere" })).toThrow(
      /unknown source "elsewhere"/,
    );
    expect(() => parseBuilderSnapshot({ ...served, dataAsOf: 1 })).toThrow(/no dataAsOf/);
    expect(() => parseBuilderSnapshot({ ...served, parts: {} })).toThrow(/no parts list/);
    expect(() => parseBuilderSnapshot({ ...served, offers: null })).toThrow(/no offers list/);
    expect(() => parseBuilderSnapshot({ ...served, slots: {} })).toThrow(/no slots list/);
    expect(() => parseBuilderSnapshot({ ...served, presets: undefined })).toThrow(/no presets map/);
    expect(() => parseBuilderSnapshot({ ...served, kinds: undefined })).toThrow(/no kinds map/);
  });
});

describe("parseBuilderPrices", () => {
  it("accepts generated prices as served", async () => {
    const { prices } = await fixtureSnapshot();
    expect(parseBuilderPrices(roundTrip(prices))).toEqual(prices);
  });

  it("refuses a file without a price table", async () => {
    const { prices } = await fixtureSnapshot();
    expect(() => parseBuilderPrices({ ...prices, prices: null })).toThrow(/no price table/);
    expect(() => parseBuilderPrices({ ...prices, prices: { items: {} } })).toThrow(
      /no price table/,
    );
    expect(() => parseBuilderPrices({ ...prices, schema: 0 })).toThrow(SnapshotVersionError);
  });
});

describe("retrySnapshotLoad", () => {
  it("retries three times, but never a snapshot of another version", () => {
    const failure = new Error("network");
    expect([0, 1, 2, 3].map((n) => retrySnapshotLoad(n, failure))).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(retrySnapshotLoad(0, new SnapshotVersionError(2))).toBe(false);
  });
});
