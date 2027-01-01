import { beforeAll, describe, expect, it } from "vitest";
import { resolveBuild, type ItemAvailability } from "@tarkov/data";
import { capturedBench } from "../../../test/bench.js";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../../../test/m4a1-24.js";
import { priceBench } from "./bench-price.js";
import { benchStats, priceStat } from "./bench-stats.js";
import { specOf } from "./swap-options.js";
import { benchWarnings, lacksBarrel, missingBarrel, nearestSlot } from "./warnings.js";
import { buyLine, cannotBuy } from "./where-to-buy.js";

let captured: Awaited<ReturnType<typeof capturedBench>>;
beforeAll(async () => {
  captured = await capturedBench(M4A1);
});
const READY = { state: "ready", asOf: "2026-12-30T00:00:00.000Z" } as const;
const BARREL = "mod_reciever/mod_barrel";
const without = (path: string) =>
  Object.fromEntries(Object.entries(M4A1_24).filter(([p]) => !p.startsWith(path)));
const questName = (id: string) => (id === "the-guide" ? "The Guide" : undefined);

const priced = (build: Readonly<Record<string, string>>, gate = LL2_PROFILE) => {
  const { bench, presets } = captured;
  const parts = resolveBuild(bench.tree, build, bench.parts).placed.map((p) => p.part);
  return priceBench(gate, bench.weapon, parts, presets);
};

describe("priceBench", () => {
  it("prices what the player can buy and names what it leaves out", () => {
    const { price, leftOut } = priced(M4A1_24);
    expect(price.status).toBe("priced");
    expect(leftOut.map(captured.nameOf)).toContain("PMAG D60");
  });
  it("leaves nothing out with every gate open", () => {
    const { bench, presets } = captured;
    const parts = resolveBuild(bench.tree, M4A1_24, bench.parts).placed.map((p) => p.part);
    expect(priceBench(null, bench.weapon, parts, presets).leftOut).toEqual([]);
  });
});

describe("benchStats", () => {
  it("compares each figure with the default preset", () => {
    const { bench, presets } = captured;
    const stock = specOf(bench, presets[0]!.attachments);
    const stats = benchStats(specOf(bench, M4A1_24), stock, false);
    expect(Object.fromEntries(stats.map((s) => [s.label, `${s.value} | ${s.note}`]))).toEqual({
      Ergonomics: "69.2 | 14.2 better",
      "Vert. recoil": "68.8 | 9.3 better",
      "Horiz. recoil": "197.7 | 26.7 better",
      "Accuracy, MOA": "2.75 | 0.58 worse",
      "Weight, kg": "5.37 | 2.52 worse",
      "Sight range, m": "800 | 200 over stock",
    });
  });
  it("shows no accuracy for a gun with no barrel", () => {
    const build = without(BARREL);
    expect(missingBarrel(captured.bench.tree, build)?.path).toBe(BARREL);
    expect(benchStats(specOf(captured.bench, build), null, true)[3]).toMatchObject({
      value: "None",
      note: "Needs a barrel",
    });
  });
  it("asks the default preset whether a gun with no barrel slot takes one", () => {
    const { bench, presets } = captured;
    expect(lacksBarrel(bench.tree, M4A1_24, presets)).toBe(false);
    expect(lacksBarrel(bench.tree, {}, presets)).toBe(true);
    // A gun whose presets have no barrel is one that comes with its own.
    expect(lacksBarrel(bench.tree, {}, [])).toBe(false);
  });
  it("says so when nothing differs, and claims nothing without a default preset", () => {
    const spec = specOf(captured.bench, M4A1_24);
    expect(benchStats(spec, spec, false).map((s) => s.note)).toEqual(
      Array(6).fill("Same as stock"),
    );
    expect(benchStats(spec, null, false).every((s) => s.note === "")).toBe(true);
  });
});

describe("priceStat", () => {
  it("names the one part it leaves out, or counts them", () => {
    const price = { status: "priced", totalRUB: 548038, presetId: null } as const;
    const stat = (leftOut: string[]) =>
      priceStat({ price, leftOut }, READY, 24, (id) => id.toUpperCase());
    expect(stat([])).toMatchObject({ value: "₽548,038", note: "24 parts", direction: null });
    expect(stat(["d60"]).note).toBe("Without D60");
    expect(stat(["a", "b"]).note).toBe("Leaves out 2 parts");
  });
  it("waits for prices", () => {
    expect(priceStat(null, { state: "loading" }, 1, String).note).toBe("Waiting for prices");
    expect(priceStat(null, { state: "error", message: "x" }, 1, String).note).toBe(
      "Prices didn't load",
    );
  });
  it("marks a sum with unknown prices as a minimum", () => {
    const price = { status: "unknown", knownRUB: 1000, unpriced: ["x"], presetId: null } as const;
    expect(priceStat({ price, leftOut: [] }, READY, 1, String)).toMatchObject({
      value: "₽1,000+",
      note: "Without x",
    });
  });
});

describe("benchWarnings", () => {
  const warn = (build: Readonly<Record<string, string>>, orphaned: string[] = []) => {
    const { bench, availabilityUnder, nameOf } = captured;
    return benchWarnings({
      weapon: bench.weapon,
      tree: bench.tree,
      resolved: resolveBuild(bench.tree, build, bench.parts),
      orphaned,
      bench: priced(build),
      gate: LL2_PROFILE,
      availabilityOf: availabilityUnder(LL2_PROFILE),
      nameOf,
      partName: (id) => bench.parts.get(id)?.shortName,
      questName,
    });
  };

  it("names the part that can't be bought and points at its slot", () => {
    const all = warn({ ...M4A1_24, mod_reciever: "55d355e64bdc2d962f8b4569" });
    const magazine = all.find((w) => w.text.includes("PMAG D60"));
    expect(magazine?.action).toMatchObject({ type: "select", buyable: true });
  });
  it("says what the author couldn't buy, and nothing of the reader", () => {
    const text = (id: string, others: string[], questNames = questName) =>
      benchWarnings({
        weapon: captured.bench.weapon,
        tree: captured.bench.tree,
        resolved: resolveBuild(captured.bench.tree, M4A1_24, captured.bench.parts),
        orphaned: [],
        bench: {
          price: { status: "priced", totalRUB: 1, presetId: null },
          leftOut: [id, ...others],
        },
        gate: null,
        who: "author",
        availabilityOf: () => ({ available: false, reason: "flea-locked" }),
        nameOf: captured.nameOf,
        partName: () => undefined,
        questName: questNames,
      })[0]?.text;
    const [grip, magazine] = Object.values(M4A1_24) as [string, string];
    expect(text(grip, [])).toBe("GRAL-S is only on the flea market.");
    expect(text(grip, [magazine])).toBe("The author couldn't buy GRAL-S and PMAG D60.");
    const none = { price: { status: "unobtainable", missing: ["w"] }, leftOut: [] } as const;
    expect(priceStat(none, READY, 1, String, "author").note).toBe(
      "The author couldn't buy this gun",
    );
    expect(priceStat(none, READY, 1, String).note).toBe("You can't buy this gun yet");
  });
  it("says a gun with no barrel won't work", () => {
    expect(warn(without(BARREL))[0]).toEqual({
      text: "This gun has no barrel. It won't work until you add one.",
      action: { label: "Pick one", type: "select", path: BARREL, buyable: false },
    });
  });
  it("names parts of a loaded build that don't fit, and counts ones gone from the game", () => {
    const text = (...orphaned: string[]) => warn(M4A1_24, orphaned).at(-1);
    const [a, b, c, d] = Object.values(M4A1_24) as [string, string, string, string];
    expect(text(a)).toEqual({
      text: "A part of this build doesn't fit the gun: GRAL-S.",
      action: { label: "Dismiss", type: "dismissOrphaned" },
    });
    expect(text(a, b, c, d)?.text).toBe(
      "4 parts of this build don't fit the gun: GRAL-S, PMAG D60 and 2 others.",
    );
    expect(text("gone")?.text).toBe("A part of this build is no longer in the game.");
    expect(text(a, "gone", "gone-too")?.text).toBe(
      "A part of this build doesn't fit the gun: GRAL-S. 2 parts of this build are no longer in the game.",
    );
  });
});

describe("nearestSlot", () => {
  it("falls back to the part above, then to the first slot", () => {
    const { tree } = captured.bench;
    expect(nearestSlot(tree, without(BARREL), `${BARREL}/mod_muzzle/mod_muzzle`)?.path).toBe(
      BARREL,
    );
    expect(nearestSlot(tree, {}, null)?.path).toBe(tree.slots[0]!.path);
  });
});

describe("where to buy", () => {
  const no = (a: Extract<ItemAvailability, { available: false }>) => ({
    line: buyLine(a, questName),
    sentence: cannotBuy("X", a, LL2_PROFILE, questName),
  });
  it("says what each kind of locked part is waiting on", () => {
    const trader = { traderNormalizedName: "mechanic", payment: "cash", preset: null } as const;
    expect([
      no({ available: false, reason: "trader-ll-required", minLevel: 4, ...trader }),
      no({
        available: false,
        reason: "quest-required",
        questNormalizedName: "the-guide",
        ...trader,
      }),
      no({
        available: false,
        reason: "untracked-trader",
        minLevel: 1,
        payment: "cash",
        traderNormalizedName: "ref",
      }),
      no({ available: false, reason: "flea-level-required", minPlayerLevel: 30 }),
      no({ available: false, reason: "flea-locked" }),
      no({ available: false, reason: "flea-unlisted" }),
      no({ available: false, reason: "no-sources" }),
    ]).toMatchInlineSnapshot(`
      [
        {
          "line": "Needs Mechanic LL4",
          "sentence": "X needs Mechanic LL4, and you have LL2.",
        },
        {
          "line": "Needs the quest The Guide",
          "sentence": "X needs the quest The Guide.",
        },
        {
          "line": "Only from Ref",
          "sentence": "Only Ref sells X, and we don't track that trader yet.",
        },
        {
          "line": "Needs level 30 for the flea",
          "sentence": "X needs level 30 for the flea market, and you are level 26.",
        },
        {
          "line": "Only on the flea",
          "sentence": "X is only on the flea market, and you haven't opened it.",
        },
        {
          "line": "None on the flea now",
          "sentence": "Nobody is selling X on the flea market right now.",
        },
        {
          "line": "Not sold",
          "sentence": "Nobody sells X. You have to find it in raid.",
        },
      ]
    `);
  });
  it("says where an available part is sold", () => {
    const offer = { available: true, traderNormalizedName: "mechanic", preset: null } as const;
    const line = (a: ItemAvailability) => buyLine(a, questName);
    expect(line({ available: true, kind: "flea", priceRUB: 36666 })).toBe("Flea, ₽36,666");
    expect(
      line({
        ...offer,
        kind: "barter",
        minLevel: 4,
        priceRUB: 89999,
        barterId: "b",
        assumedQuest: null,
      }),
    ).toBe("Mechanic LL4 barter, ₽89,999");
    expect(
      line({ ...offer, kind: "trader", minLevel: 4, priceRUB: null, assumedQuest: "the-guide" }),
    ).toBe("Mechanic LL4 after The Guide");
    expect(buyLine(null, questName)).toBe("");
  });
});
