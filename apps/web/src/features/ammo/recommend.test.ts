import { beforeAll, describe, expect, it } from "vitest";
import type { AmmoData, AmmoRound, PriceGate } from "@tarkov/data";
import { C12, C556, C762, profileAt, roundNamed } from "../../test/ammo.js";
import { capturedAmmoData } from "../../test/captured-data.js";
import { armorPreset, targetOf, type ArmorClass } from "./armor.js";
import { evaluateRounds, hitUnit, type AmmoRow } from "./evaluate.js";
import { bestBuy, betterRounds, workToward } from "./recommend.js";
import { sortRounds } from "./sort.js";

let data: AmmoData;
beforeAll(async () => {
  data = await capturedAmmoData();
});

const inCaliber = (caliber: string) => data.rounds.filter((r) => r.caliber === caliber);
const rowsOf = (rounds: readonly AmmoRound[], cls: ArmorClass, gate: PriceGate) =>
  evaluateRounds(rounds, targetOf(armorPreset(cls, data), data, 1), gate);
const say = (row: AmmoRow | null) =>
  row === null ? null : `${row.round.shortName} ${row.kill?.hitsToKill}, ${row.access.text}`;
const inRaid = (rows: readonly AmmoRow[]) =>
  betterRounds(rows).filter((row) => row.access.status === "raid");
/** The same rows however the file lists its rounds and their sources. */
const shuffled = (rounds: readonly AmmoRound[]) =>
  [...rounds].reverse().map((r) => ({ ...r, sources: [...r.sources].reverse() }));

describe("the answer for 5.56x45 with every trader at level 2", () => {
  const answer = (rows: readonly AmmoRow[]) => ({
    now: say(bestBuy(rows)),
    next: workToward(rows).map(say),
    raid: inRaid(rows).map(say),
    table: sortRounds(rows, "kill").map((r) => `${r.round.shortName} ${r.kill?.hitsToKill}`),
  });

  it("is FMJ at class 4, in 10 hits", () => {
    for (const rounds of [inCaliber(C556), shuffled(inCaliber(C556))]) {
      expect(answer(rowsOf(rounds, 4, profileAt(2)))).toEqual({
        now: "FMJ 10, Peacekeeper LL2",
        next: [
          "M855 7, Needs Peacekeeper LL3",
          "M856A1 4, Needs Peacekeeper LL4",
          "M855A1 3, Craft, Workbench 3",
        ],
        raid: ["SSA AP 3, Only found in raid", "M995 3, Only found in raid"],
        table:
          "SSA AP 3,M995 3,M855A1 3,M856A1 4,SOST 6,M855 7,FMJ 10,M856 13,RRLP 19,Warmage 21,HP 23".split(
            ",",
          ),
      });
    }
  });

  it("is FMJ at class 6, in 14 hits", () => {
    for (const rounds of [inCaliber(C556), shuffled(inCaliber(C556))]) {
      expect(answer(rowsOf(rounds, 6, profileAt(2)))).toEqual({
        now: "FMJ 14, Peacekeeper LL2",
        next: [
          "M855 9, Needs Peacekeeper LL3",
          "M856A1 6, Needs Peacekeeper LL4",
          "M855A1 5, Craft, Workbench 3",
        ],
        raid: ["SSA AP 4, Only found in raid", "M995 4, Only found in raid"],
        table:
          "SSA AP 4,M995 4,M855A1 5,M856A1 6,SOST 8,M855 9,FMJ 14,M856 20,Warmage 21,HP 23,RRLP 25".split(
            ",",
          ),
      });
    }
  });
});

it("counts every pellet of a shell: Express kills through class 4 in 5", () => {
  const express = roundNamed(data, "Express", C12);
  expect(rowsOf([express], 4, null)[0]!.kill!.hitsToKill).toBe(5);
  expect(rowsOf([{ ...express, projectiles: 1 }], 4, null)[0]!.kill!.hitsToKill).not.toBe(5);
});

describe("bestBuy", () => {
  it("follows each trader's own level", () => {
    const at = (gate: PriceGate) => say(bestBuy(rowsOf(inCaliber(C556), 4, gate)));
    expect(at(profileAt(1, { peacekeeper: 4 }))).toBe("M856A1 4, Peacekeeper LL4");
    expect(at(profileAt(4, { peacekeeper: 1 }))).toBe("M856 13, Peacekeeper LL1");
    expect(at(null)).toBe("M856A1 4, Peacekeeper LL4");
  });

  it("takes cash over a trade that kills sooner, and a trade when there is no cash", () => {
    const ps = roundNamed(data, "PS", C762);
    const trade = { ...ps, sources: ps.sources.filter((s) => s.kind === "barter") };
    const us = roundNamed(data, "US", C762);
    expect(say(bestBuy(rowsOf([trade, us], 4, profileAt(2))))).toBe("US 7, Prapor LL1");
    expect(say(bestBuy(rowsOf([trade], 4, profileAt(2))))).toBe("PS 4, Prapor LL2 trade");
    // Its cash offer, still locked, changes neither.
    expect(say(bestBuy(rowsOf([ps, us], 4, profileAt(2))))).toBe("US 7, Prapor LL1");
    expect(say(bestBuy(rowsOf([ps], 4, profileAt(2))))).toBe("PS 4, Prapor LL2 trade");
  });

  it("breaks a tie on the cheaper round, and one with no price comes last", () => {
    // With no armor, two rounds that both kill in two hits for certain are the same round.
    const [sp, us] = [roundNamed(data, "SP", C762), roundNamed(data, "US", C762)];
    const free = { ...sp, sources: sp.sources.map((s) => ({ ...s, priceRUB: null })) };
    for (const pair of [
      [free, us],
      [us, free],
    ]) {
      expect(bestBuy(rowsOf(pair, 0, profileAt(2)))?.round.shortName).toBe("US");
    }
    expect(bestBuy(rowsOf([us, sp], 0, profileAt(2)))?.round.shortName).toBe("SP");
  });

  it("does not let a rounding error in the chance outrank a lower price", () => {
    const [sp, us] = rowsOf(
      [roundNamed(data, "SP", C762), roundNamed(data, "US", C762)],
      0,
      profileAt(2),
    );
    const noisy = { ...sp!, kill: { ...sp!.kill!, curve: [0, 1 - 1e-12] } };
    expect(bestBuy([us!, noisy])?.round.shortName).toBe("SP");
  });

  it("is nothing when no trader sells the caliber", () => {
    const unsold = inCaliber("Caliber784x49").map((r) => ({ ...r, sources: [] }));
    const rows = rowsOf(unsold, 4, profileAt(2));
    expect(unsold).toHaveLength(1);
    expect(bestBuy(rows)).toBeNull();
    expect(workToward(rows)).toEqual([]);
    expect(inRaid(rows).map((r) => r.round.shortName)).toEqual(["ME"]);
  });
});

describe("workToward", () => {
  const hits = (rows: readonly AmmoRow[]) => rows.map((r) => r.kill!.hitsToKill!);

  it("puts what is fewest levels away first, each in fewer hits than the one before", () => {
    for (const cls of [2, 3, 4, 5, 6] as const) {
      for (const caliber of [C556, C762, C12]) {
        const rows = rowsOf(inCaliber(caliber), cls, profileAt(1));
        const steps = hits([bestBuy(rows)!, ...workToward(rows)]);
        expect(steps).toEqual([...new Set(steps)].sort((a, b) => b - a));
        expect(steps.length).toBeLessThanOrEqual(4);
      }
    }
    const rows = rowsOf(inCaliber(C556), 4, profileAt(1));
    expect(say(bestBuy(rows))).toBe("M856 13, Peacekeeper LL1");
    // Four steps would be FMJ 10, M855 7, M856A1 4, M855A1 3: the first and the last two stay.
    expect(workToward(rows).map(say)).toEqual([
      "FMJ 10, Needs Peacekeeper LL2",
      "M856A1 4, Needs Peacekeeper LL4",
      "M855A1 3, Craft, Workbench 3",
    ]);
  });

  it("starts with a trade you could make now", () => {
    const rows = rowsOf(inCaliber(C762), 4, profileAt(2));
    expect(say(bestBuy(rows))).toBe("T-45M1 6, Prapor LL1");
    expect(say(workToward(rows)[0]!)).toBe("PS 4, Prapor LL2 trade");
  });

  it("starts from nothing when there is nothing to buy", () => {
    const rows = rowsOf([roundNamed(data, "M856A1", C556)], 4, profileAt(1));
    expect(bestBuy(rows)).toBeNull();
    expect(workToward(rows).map(say)).toEqual(["M856A1 4, Needs Peacekeeper LL4"]);
  });

  it("never names a round from Ref, which betterRounds still counts", () => {
    const sost = roundNamed(data, "SOST", C556);
    const fromRef = { ...sost, sources: sost.sources.filter((s) => s.seller === "ref") };
    const rows = rowsOf([fromRef, roundNamed(data, "FMJ", C556)], 4, profileAt(4));
    expect(say(bestBuy(rows))).toBe("FMJ 10, Peacekeeper LL2");
    expect(workToward(rows)).toEqual([]);
    expect(inRaid(rows)).toEqual([]);
    expect(betterRounds(rows).map(say)).toEqual(["SOST 6, Ref LL2 trade"]);
  });
});

describe("rounds that need more hits than are simulated", () => {
  /** Too thick and too durable for anything here: only there to reach the limit. */
  const wall = {
    plate: null,
    soft: {
      armorClass: 6,
      maxDurability: 10_000,
      currentDurability: 10_000,
      materialDestructibility: 0.1,
      bluntThroughput: 0.01,
    },
  };

  it("are the best buy when nothing kills, and never a step up", () => {
    const rows = evaluateRounds(
      [roundNamed(data, "HP", C556), roundNamed(data, "M855", C556)],
      wall,
      profileAt(1),
    );
    expect(rows.map((r) => r.kill?.hitsToKill)).toEqual([null, null]);
    expect(bestBuy(rows)?.round.shortName).toBe("HP");
    expect(workToward(rows)).toEqual([]);
    expect(betterRounds(rows)).toEqual([]);
  });
});

describe("explosives", () => {
  it("get no figures, and are never recommended", () => {
    const rows = rowsOf(inCaliber("Caliber40x46"), 4, null);
    expect(rows.map((r) => [r.round.shortName, r.kill, r.access.status])).toEqual([
      ["M386", null, "buyable"],
    ]);
    expect(bestBuy(rows)).toBeNull();
    expect(workToward(rows)).toEqual([]);
    expect(inRaid(rows)).toEqual([]);

    const flash = { ...roundNamed(data, "7mm", C12), kind: "flashbang" };
    expect(rowsOf([flash], 4, null)[0]!.kill).toBeNull();
  });
});

describe("hitUnit", () => {
  it("counts shells for anything a shotgun fires or with several projectiles", () => {
    const [slug, fmj] = [roundNamed(data, "Slug", C12), roundNamed(data, "FMJ", C556)];
    expect([hitUnit(slug, 1), hitUnit(slug, 2), hitUnit(fmj, 1), hitUnit(fmj, 2)]).toEqual([
      "shell",
      "shells",
      "hit",
      "hits",
    ]);
    expect(hitUnit({ ...fmj, projectiles: 2 }, null)).toBe("shells");
  });
});
