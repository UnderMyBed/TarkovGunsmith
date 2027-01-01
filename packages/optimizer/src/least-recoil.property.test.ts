import { describe, expect, it } from "vitest";
import { adaptMod, itemAvailability, partsById, resolveBuild, weaponPaths } from "@tarkov/data";
import { weaponSpec } from "@tarkov/ballistics";
import { prng } from "./__fixtures__/random-problem.js";
import {
  compareJudged,
  judge,
  offer,
  randomRecords,
  withLocks,
  withWishes,
  type Judged,
  type RecordsCase,
} from "./__fixtures__/random-records.js";
import { leastRecoil } from "./least-recoil.js";

const CASES = 500;
const LEVELS = 4;

/** Judge a build by its parts alone. */
const FREE = { budget: true, pins: true };

/**
 * `c` with one more preset, of a build whose parts fit together, that some profiles can't buy; and one or two of its
 * parts, which take off more recoil than any other, no longer sold by themselves.
 */
function withScarceKit(c: RecordsCase, rnd: () => number): RecordsCase {
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
  const whole = c.builds.filter((b) => judge(soldToo(c, [...c.catalog.keys()]), b, FREE) !== null);
  const attachments = pick(whole.length > 0 ? whole : c.builds);
  const ids = Object.values(attachments);
  const scarce = new Set(ids.length === 0 ? [] : [pick(ids), pick(ids)]);
  const price = Math.floor(rnd() * 60) * 100;
  const kit = { id: "kit", attachments, buyFor: rnd() < 0.5 ? [offer(price, 1)] : [] };
  const parts = c.input.parts.map((p) =>
    scarce.has(p.id)
      ? { ...p, buyFor: [], properties: { ...p.properties, recoilModifier: -0.4 } }
      : p,
  );
  const presets = [...c.input.presets!, kit];
  return { ...c, catalog: partsById(parts), input: { ...c.input, parts, presets } };
}

/** `c` where many builds tie on recoil, so that the price decides. */
function withTies(c: RecordsCase): RecordsCase {
  const parts = c.input.parts.map((p) => {
    const recoilModifier = adaptMod(p).recoilModifier < -0.1 ? -0.1 : 0;
    return { ...p, properties: { ...p.properties, recoilModifier } };
  });
  return { ...c, catalog: partsById(parts), input: { ...c.input, parts } };
}

/** `c` where the profile can buy the gun as any of its presets. */
function everyPreset(c: RecordsCase): RecordsCase {
  const presets = c.input.presets!.map((p) => ({ ...p, buyFor: [offer(0, 1)] }));
  return { ...c, input: { ...c.input, presets } };
}

/** `c` where the parts that come with the gun are also sold by themselves. */
function soldToo(c: RecordsCase, brought: readonly string[]): RecordsCase {
  const catalog = new Map(c.catalog);
  for (const id of brought) catalog.set(id, { ...c.catalog.get(id)!, buyFor: [offer(0, 1)] });
  return { ...c, catalog };
}

function ergonomicsOf(c: RecordsCase, attachments: Readonly<Record<string, string>>): number {
  const { placed } = resolveBuild(c.input.slotTree, attachments, c.catalog);
  return weaponSpec(
    c.input.weapon,
    placed.map((p) => adaptMod(p.part)),
  ).ergonomics;
}

/** Every build of `c` the rules allow, whatever it costs. */
function judgedBuilds(c: RecordsCase) {
  return c.builds.flatMap((attachments) => {
    const judged = judge(c, attachments, { budget: true });
    return judged === null
      ? []
      : [{ attachments, judged, ergonomics: ergonomicsOf(c, attachments) }];
  });
}

describe("leastRecoil — against brute force", () => {
  // Every build of every random weapon is judged by the Builder's own rules, three times over, so
  // the weapons are kept to 2,000 builds. The timeout is headroom for a slow runner under
  // coverage, not a claim.
  it(`finds the least recoil at ${LEVELS} random ergonomics on ${CASES} random weapons`, () => {
    const rnd = prng(343);
    const tally = {
      ...{ found: 0, none: 0, overBudget: 0, exact: 0, traded: 0, locks: 0, needs: 0 },
      // The answer holds a part only a preset brings; a better build needs more copies than any
      // way brings, or a preset the profile can't buy; the answer pays for copies past those
      // that come with the gun.
      ...{ presetOnly: 0, tooMany: 0, shut: 0, paidCopies: 0 },
    };
    let t = 0;
    while (t < CASES) {
      const plain = randomRecords(rnd, 2_000);
      if (plain === null || plain.builds.length < 2) continue;
      const even = rnd() < 0.4 ? withTies(plain) : plain;
      const base = rnd() < 0.7 ? withScarceKit(even, rnd) : even;
      const wished = withWishes(rnd() < 0.5 ? withLocks(base, rnd) : base, rnd);
      const c: RecordsCase = { ...wished, input: { ...wished.input, objective: "min-recoil" } };
      const { constraints } = c.input;
      const builds = judgedBuilds(c);
      // Most weapons that can't keep the constraints at all say nothing about ergonomics.
      if (builds.length === 0 && rnd() < 0.9) continue;
      const ways = weaponPaths(constraints.profile, c.input.weaponItem, c.input.presets);
      const brought = [...new Set(ways.flatMap((way) => [...way.covers.keys()]))];
      const scarce = (id: string) =>
        !itemAvailability(c.catalog.get(id)!, constraints.profile).available;
      const sold = judgedBuilds(soldToo(c, brought));
      const open = judgedBuilds(everyPreset(c));
      const at = leastRecoil(c.input);
      t++;
      for (let level = 0; level < LEVELS; level++) {
        const label = `case ${t}, level ${level}`;
        // Mostly what some build has, so that "at least" is put to the test, or one point past it.
        const some = builds[Math.floor(rnd() * builds.length)]?.ergonomics ?? 50;
        const minErgonomics = some + (rnd() < 0.8 ? 0 : 1);
        const passing = builds.filter((b) => b.ergonomics >= minErgonomics);
        let best: Judged | null = null;
        for (const { judged } of passing) {
          if (best === null || compareJudged(judged, best) < 0) best = judged;
        }

        const result = at(minErgonomics);
        if (best === null) {
          expect(result, label).toEqual({ ok: false, reason: "none" });
          tally.none++;
          continue;
        }
        const tied = passing.filter((b) => compareJudged(b.judged, best) === 0);
        const fits = (attachments: Readonly<Record<string, string>>) =>
          constraints.budgetRub === undefined || judge(c, attachments) !== null;
        if (!result.ok) {
          expect(result.reason, label).toBe("over-budget");
          expect(
            tied.some((b) => !fits(b.attachments)),
            label,
          ).toBe(true);
          tally.overBudget++;
          continue;
        }
        const { attachments } = result.build;
        const mine = judge(c, attachments, { budget: true });
        expect(mine, label).not.toBeNull();
        expect(compareJudged(mine!, best), label).toBe(0);
        const ergonomics = ergonomicsOf(c, attachments);
        // Of builds that tie on all of that, one with the most ergonomics.
        expect(ergonomics, label).toBe(Math.max(...tied.map((b) => b.ergonomics)));
        expect(result.stats.ergonomics, label).toBe(ergonomics);
        expect(fits(attachments), label).toBe(true);
        tally.found++;
        if (ergonomics === minErgonomics) tally.exact++;
        if (builds.some((b) => compareJudged(b.judged, best) < 0)) tally.traded++;
        if (constraints.lockedSlots !== undefined) tally.locks++;
        if (constraints.needs!.length > 0) tally.needs++;

        const chosen = Object.entries(attachments)
          .filter(([at]) => !constraints.lockedSlots?.has(at) && !constraints.pinnedSlots.has(at))
          .map(([, id]) => id);
        if (chosen.some(scarce)) tally.presetOnly++;
        const beats = (b: (typeof builds)[number]) =>
          b.judged.rating < best.rating - 1e-9 && b.ergonomics >= minErgonomics;
        if (sold.some(beats)) tally.tooMany++;
        if (open.some(beats)) tally.shut++;
        const copies = (id: string) => chosen.filter((other) => other === id).length;
        if (brought.some((id) => ways.every((way) => copies(id) > (way.covers.get(id) ?? 0))))
          tally.paidCopies++;
      }
    }
    for (const [kind, n] of Object.entries(tally)) {
      expect(n, `${kind} in ${JSON.stringify(tally)}`).toBeGreaterThan(20);
    }
  }, 120_000);
});
