import { describe, expect, it } from "vitest";
import { adaptMod, priceUnder, resolveBuild, weaponPaths, type AttachablePart } from "@tarkov/data";
import { weaponSpec } from "@tarkov/ballistics";
import { prng } from "./__fixtures__/random-problem.js";
import { randomRecords, type RecordsCase } from "./__fixtures__/random-records.js";
import { findBuild } from "./find-build.js";
import type { BuildLimit } from "./types.js";

const CASES = 500;
const TO_FIND = 1e8;

interface Judged {
  readonly ids: readonly string[];
  readonly figures: Readonly<Record<BuildLimit["stat"], number>>;
  /** Roubles, and {@link TO_FIND} for the gun and each part the profile can't buy. */
  readonly cost: number;
}

/** What the page's rules make of a build, or `null` when they don't allow it. */
function judge(c: RecordsCase, attachments: Readonly<Record<string, string>>): Judged | null {
  const { slotTree, weapon, weaponItem, presets, constraints } = c.input;
  const resolved = resolveBuild(slotTree, attachments, c.catalog);
  if (resolved.conflicts.length + resolved.missingRequired.length + resolved.orphaned.length > 0) {
    return null;
  }
  const parts: AttachablePart[] = resolved.placed.map((p) => p.part);
  const spec = weaponSpec(weapon, parts.map(adaptMod));
  const costs = weaponPaths(constraints.profile, weaponItem, presets).map((path) => {
    const supplied = new Map(path.covers);
    let cost = path.availability.priceRUB ?? TO_FIND;
    for (const part of parts) {
      const left = supplied.get(part.id) ?? 0;
      if (left > 0) supplied.set(part.id, left - 1);
      else cost += priceUnder(constraints.profile, part) ?? TO_FIND;
    }
    return cost;
  });
  const alone = parts.reduce(
    (sum, part) => sum + (priceUnder(constraints.profile, part) ?? TO_FIND),
    TO_FIND,
  );
  return {
    ids: parts.map((p) => p.id),
    figures: {
      ergonomics: spec.ergonomics,
      recoil: spec.verticalRecoil + spec.horizontalRecoil,
      weight: spec.weight,
    },
    cost: costs.length === 0 ? alone : Math.min(...costs),
  };
}

const within = (figure: number, { compare, value }: BuildLimit) =>
  compare === ">=" ? figure >= value - 1e-6 : figure <= value + 1e-6;

describe("findBuild — against brute force", () => {
  // Every build of every random weapon is judged by `resolveBuild`, `weaponSpec` and the page's
  // price rule. The timeout is headroom for a slow runner under coverage, not a claim.
  it(`finds a build whenever there is one, near the cheapest, on ${CASES} random weapons`, () => {
    const rnd = prng(332);
    const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
    const tally = { found: 0, none: 0, toFind: 0, needs: 0, tight: 0, unproven: 0 };
    for (let t = 0; t < CASES; t++) {
      const c = randomRecords(rnd, 20_000);
      if (c === null) continue;
      const builds = c.builds.flatMap((b) => judge(c, b) ?? []);
      const ids = [...c.catalog.keys()];
      const needs = Array.from(
        { length: int(0, 2) },
        () => new Set(Array.from({ length: int(1, 3) }, () => pick(ids))),
      );
      // Limits at what some build does, which are the hard ones to meet.
      const limits: BuildLimit[] = [];
      for (const stat of ["ergonomics", "recoil", "weight"] as const) {
        if (builds.length === 0 || rnd() < 0.3) continue;
        const compare = (stat === "ergonomics") === rnd() < 0.9 ? ">=" : "<=";
        limits.push({ stat, compare, value: pick(builds).figures[stat] });
      }
      const passing = builds.filter(
        (b) =>
          needs.every((need) => b.ids.some((id) => need.has(id))) &&
          limits.every((limit) => within(b.figures[limit.stat], limit)),
      );
      const { weapon, weaponItem, presets, slotTree, parts, constraints } = c.input;
      const result = findBuild({
        weapon,
        weaponItem,
        presets: presets!,
        slotTree,
        parts,
        profile: constraints.profile,
        needs,
        limits,
        timeoutMs: 30_000,
      });
      const label = `case ${t}`;
      if (!result.ok) {
        // "none" is a proof. Seldom, the search ends without one: see `proven` below.
        if (result.reason === "none") {
          expect(passing, label).toEqual([]);
          tally.none++;
        } else tally.unproven++;
        continue;
      }
      expect(passing.length, label).toBeGreaterThan(0);
      const mine = judge(c, result.attachments)!;
      expect(mine, label).not.toBeNull();
      expect(
        needs.every((need) => mine.ids.some((id) => need.has(id))),
        label,
      ).toBe(true);
      for (const limit of limits) {
        expect(within(mine.figures[limit.stat], limit), `${label}: ${limit.stat}`).toBe(true);
      }
      const cheapest = Math.min(...passing.map((b) => b.cost));
      if (result.proven) {
        expect(Math.floor(mine.cost / TO_FIND), label).toBe(Math.floor(cheapest / TO_FIND));
        expect(mine.cost % TO_FIND, label).toBeLessThanOrEqual((cheapest % TO_FIND) / 0.99 + 0.01);
      } else tally.unproven++;
      tally.found++;
      if (cheapest >= TO_FIND) tally.toFind++;
      if (needs.length > 0) tally.needs++;
      if (passing.length < builds.length / 4) tally.tight++;
    }
    for (const n of [tally.found, tally.none, tally.toFind, tally.needs, tally.tight]) {
      expect(n, JSON.stringify(tally)).toBeGreaterThan(40);
    }
    // Only where the number of copies of one part decides, which these small weapons are full of.
    expect(tally.unproven, JSON.stringify(tally)).toBeLessThan(CASES * 0.05);
  }, 120_000);
});
