import { beforeAll, describe, expect, it } from "vitest";
import type { AttachablePart, ItemAvailability, PricedPreset, WeaponListItem } from "@tarkov/data";
import { capturedBench } from "../../../test/bench.js";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../../../test/m4a1-24.js";
import { priceBench } from "../bench/bench-price.js";
import { buyPlan, tickGun, tickRow, type Bought, type BuyInput, type BuyPlan } from "./buy-plan.js";

/* Made-up offers, so every rule shows: theorycraft gates, where only the price decides. */
const offer = (priceRUB: number) =>
  [
    {
      priceRUB,
      vendor: {
        __typename: "TraderOffer",
        normalizedName: "mechanic",
        minTraderLevel: 1,
        taskUnlock: null,
        trader: { normalizedName: "mechanic" },
      },
    },
  ] as unknown as AttachablePart["buyFor"];
const item = (id: string, priceRUB: number | null) =>
  ({ id, name: id, buyFor: priceRUB === null ? [] : offer(priceRUB) }) as unknown as AttachablePart;
const gun = (priceRUB: number | null) =>
  ({ id: "gun", buyFor: priceRUB === null ? [] : offer(priceRUB) }) as unknown as WeaponListItem;
const preset = (id: string, priceRUB: number, ...parts: string[]) =>
  ({
    id,
    buyFor: offer(priceRUB),
    attachments: Object.fromEntries(parts.map((p, i) => [`s${i}`, p])),
  }) as unknown as PricedPreset;

const A = item("a", 100_000);
const B = item("b", 20_000);
const RARE = item("rare", null);
const input = (parts: AttachablePart[], presets: PricedPreset[] = []): BuyInput => ({
  gate: null,
  weapon: gun(50_000),
  parts,
  presets,
});
const WITH_A = preset("with-a", 90_000, "a");
const row = (plan: BuyPlan, id: string) => plan.rows.find((r) => r.itemId === id)!;

describe("buyPlan", () => {
  it("buys the gun the way that costs least, and lists the rest once each", () => {
    const { plan, cheaper } = buyPlan(input([A, B, B], [WITH_A]), null);
    expect(plan.gun).toMatchObject({ presetId: "with-a", bought: false });
    expect(plan.included).toEqual([{ itemId: "a", count: 1 }]);
    expect(plan.rows).toMatchObject([{ itemId: "b", count: 2, have: 0 }]);
    expect(plan.leftRUB).toBe(130_000);
    expect(cheaper).toBeNull();
  });

  it("takes what is ticked off the total, and gives it back", () => {
    const at = input([A, B, B], [WITH_A]);
    const { plan } = buyPlan(at, null);
    const some = tickRow(null, "gun", plan, row(plan, "b"), true);
    expect(some).toEqual({ weaponId: "gun", presetId: "with-a", gun: false, parts: { b: 2 } });
    const after = buyPlan(at, some).plan;
    expect(after.leftRUB).toBe(90_000);
    expect(row(after, "b").have).toBe(2);
    const all = tickGun(some, "gun", after, true);
    expect(buyPlan(at, all).plan).toMatchObject({ leftRUB: 0, gun: { bought: true } });
    const gunOnly = tickRow(all, "gun", after, row(after, "b"), false);
    expect(gunOnly).toMatchObject({ gun: true, parts: {} });
    // Nothing ticked is no choice made.
    expect(tickGun(gunOnly, "gun", after, false)).toBeNull();
  });

  it("counts what was bought when the build changes, and what the gun need not bring", () => {
    const ticked: Bought = {
      weaponId: "gun",
      presetId: "with-a",
      gun: false,
      parts: { a: 1, b: 1 },
    };
    const { plan } = buyPlan(input([A, B, B, B], [WITH_A]), ticked);
    expect(plan.included).toEqual([]);
    expect(row(plan, "a")).toMatchObject({ count: 1, have: 1 });
    expect(row(plan, "b")).toMatchObject({ count: 3, have: 1 });
    expect(plan.leftRUB).toBe(90_000 + 2 * 20_000);
  });

  it("ignores ticks made on another gun", () => {
    const other: Bought = { weaponId: "x", presetId: null, gun: true, parts: { b: 1 } };
    const { plan } = buyPlan(input([B]), other);
    expect(plan).toMatchObject({ gun: { bought: false }, leftRUB: 70_000 });
    expect(tickRow(other, "gun", plan, plan.rows[0]!, true)).toMatchObject({
      weaponId: "gun",
      gun: false,
    });
  });

  it("keeps to the way of buying the gun it started with, and offers a cheaper one", () => {
    const ticked: Bought = { weaponId: "gun", presetId: null, gun: false, parts: { b: 1 } };
    const at = input([A, B], [WITH_A]);
    const { plan, cheaper } = buyPlan(at, ticked);
    expect(plan.gun.presetId).toBeNull();
    expect(plan.leftRUB).toBe(150_000);
    expect(cheaper).toEqual({ presetId: "with-a", savesRUB: 60_000 });
    // Not once the gun is bought, nor for less than prices move in a day.
    expect(buyPlan(at, { ...ticked, gun: true }).cheaper).toBeNull();
    const near = input([A, B], [preset("near", 149_500, "a")]);
    expect(buyPlan(near, ticked).cheaper).toBeNull();
  });

  it("does not offer a cheaper way while a price is missing", () => {
    const ticked: Bought = { weaponId: "gun", presetId: null, gun: false, parts: { b: 1 } };
    const unpriced = { ...RARE, buyFor: offer(0)!.map((o) => ({ ...o, priceRUB: null })) };
    const { plan, cheaper } = buyPlan(input([A, B, unpriced], [WITH_A]), ticked);
    expect(plan.unpriced).toEqual(["rare"]);
    expect(cheaper).toBeNull();
  });

  it("names what nobody sells, and still counts the rest", () => {
    const { plan } = buyPlan(input([B, RARE]), null);
    expect(plan.blocked).toEqual(["rare"]);
    expect(row(plan, "rare").availability.available).toBe(false);
    expect(plan.leftRUB).toBe(70_000);
    const have = tickRow(null, "gun", plan, row(plan, "rare"), true);
    expect(buyPlan(input([B, RARE]), have).plan.blocked).toEqual([]);
  });

  it("lists a gun nobody sells, and finds a way again when the one it kept to closes", () => {
    const none: BuyInput = { ...input([B]), weapon: gun(null) };
    expect(buyPlan(none, null).plan).toMatchObject({ blocked: ["gun"], leftRUB: 20_000 });
    const gone: Bought = { weaponId: "gun", presetId: "gone", gun: false, parts: { b: 1 } };
    expect(buyPlan(input([B]), gone).plan.gun.presetId).toBeNull();
    // Bought is bought, whatever is on sale now.
    const { plan } = buyPlan(input([B]), { ...gone, gun: true });
    expect(plan).toMatchObject({ gun: { presetId: "gone", bought: true }, leftRUB: 0 });
  });
});

describe("on the 24-part M4A1", () => {
  let at: BuyInput;
  let open: (id: string) => ItemAvailability;
  beforeAll(async () => {
    const { bench, presets, availabilityUnder } = await capturedBench(M4A1);
    const parts = Object.values(M4A1_24).map((id) => bench.parts.get(id)!);
    at = { gate: LL2_PROFILE, weapon: bench.weapon, parts, presets };
    open = availabilityUnder(LL2_PROFILE);
  });

  it("adds up to the price on the stats strip, and leaves out the same part", () => {
    const { plan } = buyPlan(at, null);
    const { price, leftOut } = priceBench(at.gate, at.weapon, at.parts, at.presets);
    expect(price.status === "priced" && plan.leftRUB).toBe(
      price.status === "priced" && price.totalRUB,
    );
    expect(plan.blocked).toEqual(leftOut);
    const listed = [...plan.included, ...plan.rows].reduce((n, r) => n + r.count, 0);
    expect(listed).toBe(24);
    for (const r of plan.rows) expect(r.availability).toEqual(open(r.itemId));
  });

  it("comes to nothing left once everything is ticked", () => {
    let ticks: Bought | null = null;
    for (;;) {
      const { plan } = buyPlan(at, ticks);
      const next = plan.rows.find((r) => r.have < r.count);
      if (next === undefined) {
        ticks = tickGun(ticks, M4A1, plan, true);
        break;
      }
      ticks = tickRow(ticks, M4A1, plan, next, true);
    }
    expect(buyPlan(at, ticks).plan).toMatchObject({ leftRUB: 0, blocked: [], unpriced: [] });
  });
});
