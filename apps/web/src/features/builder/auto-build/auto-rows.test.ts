import { beforeAll, describe, expect, it } from "vitest";
import { capturedBench } from "../../../test/bench.js";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../../../test/m4a1-24.js";
import { newPartsLine, partRows, type PartRow } from "./auto-rows.js";

let captured: Awaited<ReturnType<typeof capturedBench>>;
beforeAll(async () => {
  captured = await capturedBench(M4A1);
});

const rows = (
  yours: Readonly<Record<string, string>>,
  build: Readonly<Record<string, string>> = M4A1_24,
  withGun: ReadonlyMap<string, number> = new Map(),
) => partRows(captured.bench.tree, yours, build, withGun, captured.availabilityUnder(LL2_PROFILE));
const at = (list: readonly PartRow[], path: string) => list.find((r) => r.path === path)!;

describe("partRows", () => {
  it("lists every part in the board's order, with its slot's name", () => {
    const list = rows({});
    expect(list).toHaveLength(24);
    expect(list.slice(0, 3).map((r) => r.slot)).toEqual([
      "sight",
      "sight or mount",
      "sight or mount",
    ]);
    expect(list.at(-1)!.slot).toBe("stock");
    expect(at(list, "mod_reciever/mod_barrel/mod_gas_block").slot).toBe("gas block");
  });

  it("knows a part of yours wherever it sits, and only as many as you have", () => {
    const casv = M4A1_24["mod_reciever/mod_handguard/mod_mount_003"]!;
    const list = rows({ elsewhere: casv });
    const from = list.filter((r) => r.itemId === casv).map((r) => r.from);
    expect(from).toEqual(["yours", "shop"]);
  });

  it("says what comes with the gun, as many as it brings", () => {
    const casv = M4A1_24["mod_reciever/mod_handguard/mod_mount_003"]!;
    const list = rows({}, M4A1_24, new Map([[casv, 1]]));
    expect(list.filter((r) => r.itemId === casv).map((r) => r.from)).toEqual(["gun", "shop"]);
  });
});

describe("newPartsLine", () => {
  const row = (over: Partial<PartRow>): PartRow => ({
    path: "p",
    itemId: "i",
    slot: "s",
    from: "shop",
    availability: { available: true, kind: "flea", priceRUB: 1 },
    ...over,
  });
  const trader = (traderNormalizedName: string, minLevel: number) =>
    row({
      availability: {
        available: true,
        kind: "trader",
        traderNormalizedName,
        minLevel,
        priceRUB: 1,
        preset: null,
        assumedQuest: null,
      },
    });

  it("counts the new parts and names the highest level each trader is needed at", () => {
    expect(
      newPartsLine([
        trader("mechanic", 2),
        trader("mechanic", 4),
        trader("peacekeeper", 3),
        row({}),
      ]),
    ).toBe("4 new parts. Needs Mechanic LL4, Peacekeeper LL3 and the flea market.");
  });
  it("leaves out what you have and what comes with the gun", () => {
    expect(newPartsLine([row({ from: "yours" })])).toBe("No new parts.");
    expect(newPartsLine([row({ from: "gun" })])).toBe("1 new part.");
  });
  it("names the trader a part out of reach is waiting on", () => {
    const locked = row({
      availability: {
        available: false,
        reason: "trader-ll-required",
        traderNormalizedName: "mechanic",
        minLevel: 4,
        payment: "cash",
        preset: null,
      },
    });
    expect(newPartsLine([locked])).toBe("1 new part. Needs Mechanic LL4.");
  });
});
