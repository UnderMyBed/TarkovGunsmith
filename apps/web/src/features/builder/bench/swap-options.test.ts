import { beforeAll, describe, expect, it } from "vitest";
import { slotAtPath } from "@tarkov/data";
import { capturedBench } from "../../../test/bench.js";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../../../test/m4a1-24.js";
import {
  arrangeOptions,
  describeOptions,
  swapOptions,
  type SwapOption,
  type SwapSort,
} from "./swap-options.js";

let captured: Awaited<ReturnType<typeof capturedBench>>;
beforeAll(async () => {
  captured = await capturedBench(M4A1);
});

function optionsAt(path: string, build = M4A1_24): SwapOption[] {
  const slot = slotAtPath(captured.bench.tree, build, path)!;
  return swapOptions(captured.bench, build, slot, captured.availabilityUnder(LL2_PROFILE));
}
const arrange = (options: SwapOption[], over: Partial<Parameters<typeof arrangeOptions>[1]> = {}) =>
  arrangeOptions(options, { search: "", sort: "recoil", buyable: false, ...over });
const names = (options: readonly SwapOption[]) => options.map((o) => o.part.shortName);

describe("swapOptions on the 24-part M4A1", () => {
  it("says what each sight does to the whole build", () => {
    const pk06 = optionsAt("mod_reciever/mod_scope").find((o) => o.part.shortName === "PK-06")!;
    expect(pk06.effect?.ergonomics).toBeCloseTo(2);
    expect(pk06.effect?.recoil).toBeCloseTo(0);
    expect(pk06.effect?.lost.map((p) => captured.nameOf(p.itemId))).toEqual(["AMM", "T-1"]);
    expect(pk06.mount).toBe(false);
  });

  it("changes nothing for the part already fitted", () => {
    const fitted = optionsAt("mod_reciever/mod_scope").find((o) => o.fitted)!;
    expect(fitted.part.shortName).toBe("BRAVO4");
    expect(fitted.effect).toEqual({ ergonomics: 0, recoil: 0, lost: [] });
  });

  it("marks a bare mount in a sight slot, and says when no sight moves onto it", () => {
    const amm = optionsAt("mod_reciever/mod_scope").find((o) => o.part.shortName === "AMM");
    const mounts = optionsAt("mod_reciever/mod_scope").filter((o) => o.mount);
    expect(mounts.length).toBeGreaterThan(0);
    expect(mounts.some((o) => o.needsSight)).toBe(true);
    if (amm) expect(amm.mount).toBe(true);
    expect(optionsAt("mod_reciever/mod_handguard").some((o) => o.mount)).toBe(false);
  });

  it("lists every part that comes off with a clashing handguard", () => {
    const clashing = optionsAt("mod_reciever/mod_handguard").filter(
      (o) => (o.effect?.lost.length ?? 0) > 0,
    );
    expect(clashing.length).toBeGreaterThan(0);
    for (const o of clashing) {
      expect(o.effect!.lost.map((p) => p.path)).not.toContain("mod_reciever/mod_handguard");
    }
  });
});

describe("arrangeOptions", () => {
  const rank = (o: SwapOption) => (o.fitted ? 0 : o.mount ? 2 : 1);

  it.each<SwapSort>(["recoil", "ergonomics", "price", "keeps"])(
    "sorted by %s, keeps the fitted part first and mounts last",
    (sort) => {
      const ranks = arrange(optionsAt("mod_reciever/mod_scope"), { sort }).map(rank);
      expect(ranks[0]).toBe(0);
      expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    },
  );

  it("lists what can be bought before what cannot, best first", () => {
    const list = arrange(optionsAt("mod_magazine"), { sort: "ergonomics" }).slice(1);
    const buyable = list.map((o) => o.availability.available);
    expect(buyable).toEqual([...buyable].sort((a, b) => Number(b) - Number(a)));
    const ergo = list.filter((o) => o.availability.available).map((o) => o.effect!.ergonomics);
    expect(ergo).toEqual([...ergo].sort((a, b) => b - a));
  });

  it("searches both names and always keeps the fitted part", () => {
    const options = optionsAt("mod_reciever/mod_scope");
    expect(names(arrange(options, { search: " belomo " }))).toEqual(["BRAVO4", "PK-06"]);
  });

  it("filters to what can be bought now, the fitted part aside", () => {
    const list = arrange(optionsAt("mod_magazine"), { buyable: true });
    expect(list[0]!.part.shortName).toBe("PMAG D60");
    expect(list.slice(1).every((o) => o.availability.available)).toBe(true);
  });
});

describe("describeOptions", () => {
  const option = (over: Partial<SwapOption>): SwapOption => ({
    ...optionsAt("mod_magazine")[0]!,
    fitted: false,
    mount: false,
    availability: { available: true, kind: "flea", priceRUB: 1 },
    effect: { ergonomics: 0, recoil: 0, lost: [] },
    ...over,
  });
  const lost = { ergonomics: 0, recoil: 0, lost: [{ path: "a", itemId: "b" }] };

  it("counts what fits, what can be bought and what keeps the rest on", () => {
    expect(
      describeOptions([
        option({ fitted: true }),
        option({}),
        option({ effect: lost, mount: true }),
        option({ effect: lost, availability: { available: false, reason: "no-sources" } }),
      ]),
    ).toBe("4 fit, 1 of them mounts, listed last. You can buy 3. 1 swap keeps everything else on.");
  });
  it("says when no swap, or every swap, takes something off", () => {
    expect(describeOptions([option({}), option({})])).toBe(
      "2 fit. You can buy all of them. No swap takes anything else off.",
    );
    expect(describeOptions([option({ effect: lost })])).toContain(
      "Every swap takes something else off.",
    );
    expect(describeOptions([option({ fitted: true })])).toBe("1 fit. You can buy all of them.");
  });
});
