import { describe, expect, it } from "vitest";
import { adaptMod, resolveBuild } from "@tarkov/data";
import { weaponSpec } from "@tarkov/ballistics";
import { prng } from "./__fixtures__/random-problem.js";
import {
  compareJudged,
  judge,
  randomRecords,
  withLocks,
  withWishes,
  type Judged,
  type RecordsCase,
} from "./__fixtures__/random-records.js";
import { leastRecoilAt } from "./least-recoil.js";

const CASES = 300;

/** `c` with a free gun that comes with nothing: what the search ranks builds by. */
function bareGun(c: RecordsCase): RecordsCase {
  const [sale] = c.input.parts.flatMap((p) => p.buyFor ?? []);
  const weaponItem = {
    ...c.input.weaponItem,
    buyFor: [
      {
        ...sale!,
        priceRUB: 0,
        vendor: {
          __typename: "TraderOffer" as const,
          normalizedName: "prapor",
          minTraderLevel: 1,
          taskUnlock: null,
          trader: { normalizedName: "prapor" },
        },
      },
    ],
  };
  return { ...c, input: { ...c.input, weaponItem, presets: [], objective: "min-recoil" } };
}

function ergonomicsOf(c: RecordsCase, attachments: Readonly<Record<string, string>>): number {
  const { placed } = resolveBuild(c.input.slotTree, attachments, c.catalog);
  return weaponSpec(
    c.input.weapon,
    placed.map((p) => adaptMod(p.part)),
  ).ergonomics;
}

describe("leastRecoilAt — against brute force", () => {
  // Every build of every random weapon is judged by the Builder's own rules. The timeout is
  // headroom for a slow runner under coverage, not a claim.
  it(`finds the least recoil at a random ergonomics on ${CASES} random weapons`, () => {
    const rnd = prng(343);
    const tally = { found: 0, none: 0, overBudget: 0, exact: 0, traded: 0, locks: 0, needs: 0 };
    let t = 0;
    while (t < CASES) {
      const base = randomRecords(rnd, 20_000);
      if (base === null || base.builds.length < 2) continue;
      const c = withWishes(rnd() < 0.5 ? withLocks(base, rnd) : base, rnd);
      const { constraints } = c.input;
      const bare = bareGun(c);
      const builds = c.builds.flatMap((attachments) => {
        const judged = judge(bare, attachments, { budget: true });
        return judged === null
          ? []
          : [{ attachments, judged, ergonomics: ergonomicsOf(c, attachments) }];
      });
      // Most weapons that can't keep the constraints at all say nothing about ergonomics.
      if (builds.length === 0 && rnd() < 0.9) continue;
      const label = `case ${t++}`;
      // Mostly what some build has, so that "at least" is put to the test, or one point past it.
      const some = builds[Math.floor(rnd() * builds.length)]?.ergonomics ?? 50;
      const minErgonomics = some + (rnd() < 0.8 ? 0 : 1);
      const passing = builds.filter((b) => b.ergonomics >= minErgonomics);
      let best: Judged | null = null;
      for (const { judged } of passing) {
        if (best === null || compareJudged(judged, best) < 0) best = judged;
      }

      const result = leastRecoilAt({ ...c.input, minErgonomics });
      if (best === null) {
        expect(result, label).toEqual({ ok: false, reason: "none" });
        tally.none++;
        continue;
      }
      const fits = (attachments: Readonly<Record<string, string>>) =>
        constraints.budgetRub === undefined || judge(c, attachments) !== null;
      if (!result.ok) {
        expect(result.reason, label).toBe("over-budget");
        const tied = passing.filter((b) => compareJudged(b.judged, best) === 0);
        expect(
          tied.some((b) => !fits(b.attachments)),
          label,
        ).toBe(true);
        tally.overBudget++;
        continue;
      }
      const { attachments } = result.build;
      const mine = judge(bare, attachments, { budget: true });
      expect(mine, label).not.toBeNull();
      expect(compareJudged(mine!, best), label).toBe(0);
      const ergonomics = ergonomicsOf(c, attachments);
      expect(ergonomics, label).toBeGreaterThanOrEqual(minErgonomics);
      expect(result.stats.ergonomics, label).toBe(ergonomics);
      expect(fits(attachments), label).toBe(true);
      tally.found++;
      if (ergonomics === minErgonomics) tally.exact++;
      if (builds.some((b) => compareJudged(b.judged, best) < 0)) tally.traded++;
      if (constraints.lockedSlots !== undefined) tally.locks++;
      if (constraints.needs!.length > 0) tally.needs++;
    }
    for (const [kind, n] of Object.entries(tally)) {
      expect(n, `${kind} in ${JSON.stringify(tally)}`).toBeGreaterThan(20);
    }
  }, 120_000);
});
