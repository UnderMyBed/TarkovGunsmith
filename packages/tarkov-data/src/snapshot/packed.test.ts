import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { fixtureSnapshot } from "../__test-utils__/fixture-snapshot.js";
import { SNAPSHOT_BUDGET } from "./limits.js";
import { packSnapshot, unpackSnapshot } from "./packed.js";

const served = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const edgeSize = (value: unknown) =>
  gzipSync(JSON.stringify(value), { level: SNAPSHOT_BUDGET.gzipLevel }).length;

describe("packSnapshot", () => {
  it("loses nothing, and keeps every map in the order it was generated", async () => {
    const { snapshot } = await fixtureSnapshot();
    const loaded = unpackSnapshot(served(packSnapshot(snapshot)));
    expect(loaded).toEqual(snapshot);
    expect(Object.keys(loaded.slots)).toEqual(Object.keys(snapshot.slots));
    expect(Object.keys(loaded.offers)).toEqual(Object.keys(snapshot.offers));
  });

  it("leaves the snapshot it was given alone", async () => {
    const { snapshot } = await fixtureSnapshot();
    const before = JSON.stringify(snapshot);
    packSnapshot(snapshot);
    expect(JSON.stringify(snapshot)).toBe(before);
  });

  it("writes allowed items as positions, so the file downloads smaller", async () => {
    const { snapshot } = await fixtureSnapshot();
    const packed = packSnapshot(snapshot);
    const allowed = packed.slots.flatMap((o) => o?.slots.flatMap((s) => s.allowedItemIds) ?? []);
    expect(allowed.length).toBeGreaterThan(0);
    expect(allowed.every((entry) => typeof entry === "number")).toBe(true);
    expect(edgeSize(packed)).toBeLessThan(edgeSize(snapshot));
  });

  it("keeps a conflict with an item the snapshot does not hold, and an unusual icon", async () => {
    const { snapshot } = await fixtureSnapshot();
    const [first, ...rest] = snapshot.parts;
    const odd = {
      ...snapshot,
      parts: [
        {
          ...first!,
          iconLink: "https://assets.tarkov.dev/unknown-item-icon.webp",
          conflictingItems: ["000000000000000000000000", rest[0]!.id],
        },
        ...rest,
      ],
    };
    expect(unpackSnapshot(served(packSnapshot(odd)))).toEqual(odd);
  });

  it("refuses slots or offers of an item that is neither a weapon nor a part", async () => {
    const { snapshot } = await fixtureSnapshot();
    expect(() => packSnapshot({ ...snapshot, offers: { ...snapshot.offers, stray: [] } })).toThrow(
      /offers names stray/,
    );
    const slots = { ...snapshot.slots, stray: { kind: "", slots: [] } };
    expect(() => packSnapshot({ ...snapshot, slots })).toThrow(/slots names stray/);
  });
});

describe("unpackSnapshot", () => {
  it("refuses a position no item has", async () => {
    const { snapshot } = await fixtureSnapshot();
    const packed = packSnapshot(snapshot);
    const [first, ...rest] = packed.parts;
    const parts = [{ ...first!, conflictingItems: [1_000_000] }, ...rest];
    expect(() => unpackSnapshot({ ...packed, parts })).toThrow(/no item at position 1000000/);
  });
});
