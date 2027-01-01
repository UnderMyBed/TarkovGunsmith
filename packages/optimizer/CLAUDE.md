# `@tarkov/optimizer`

Pure-TypeScript solver for Tarkov weapon builds. Given a weapon, its slot tree, the part
catalog, constraints (profile, budget, pinned slots, locked slots) and an objective (min-recoil
/ max-ergonomics / min-weight / max-accuracy, or a weighted mix of ergonomics and recoil),
`optimize` returns the best build exactly: every required slot filled, no two parts that clash,
every pin kept wherever its path exists, every locked part kept, a part from each of `needs`, none
of `excluded` unless locked there, inside the budget — and no such build scores better on the
objective, then costs less, then has fewer parts. When none exists it says why.

`findBuild` answers a different question: the cheapest build that carries a part from each of
several sets (`needs`) and keeps ergonomics, recoil and weight inside several limits at once, as a
Gunsmith quest asks. Parts the profile can't buy are allowed, and it uses as few of them as it
can. Its answer is within 1% of the cheapest when `proven`, and "none" is always proven;
`not-found` means it ran out of time or could not tell.

`leastRecoil` (`least-recoil.ts`) returns a function that gives the least recoil at a least
ergonomics, exactly, over every way to buy the gun; then the cheapest such build, then the one with
the fewest parts, then the most ergonomics. Ask the same one for every ergonomics of a run: what
does not depend on it is worked out once. It runs the search with ergonomics in the place of price,
held to a cap on whole builds only, since a later part can win ergonomics back, and packs recoil,
price and part count into one whole number. Its `over-budget` says nothing of cheaper builds.

## How it works

- `problem.ts` — reduces the input to what the search needs: each reachable part's objective
  figure (an integer in millionths), dispersion key (max-accuracy: the part that sets the
  build's `centerOfImpact` / `deviationMax`), price under the profile, availability and
  conflicts; and each way to buy the weapon (`@tarkov/data`'s `weaponPaths`: the receiver, or a
  preset and the parts it supplies).
- `frontier.ts` / `relaxed.ts` — a keyed Pareto-frontier DP over the slot DAG, memoised per part
  and per slot definition. For a set of constraints it gives the best build on a weapon path that
  ignores part conflicts and preset cover counts: a lower bound. With no budget it keeps one
  point per dispersion key; with one, the (price, figure) frontier. Each set of `needs` met has
  points of its own, so a point is dropped as soon as nothing left to fill, in its part or outside
  it, could meet a need it lacks (`GraphIndex.within` and `outside`).
- `search.ts` — best-first search over constraint sets. The node with the lowest bound is taken
  next; its build's clashes are read with `@tarkov/data`'s `resolveBuild`, the rule the Builder
  flags builds by. A build that breaks nothing is the answer; otherwise the node is split so
  every valid build stays in some child and the broken one in none (see the function's comment
  for the rules). Two clashing parts are split on as two whole sets of parts that all clash, since
  most parts that clash do so as kinds: every buttstock with every buttpad. Weapon paths share one
  search tree, and memoised values carry from a node to its children except where a new constraint
  reaches them. `leastRecoil` first tries each node on one path no worse than any, and leaves out
  the ways to buy that can't be the best for any build.
- `solve.ts` — max-accuracy rates MOA itself, `multiplier(key) × (1 − Σ accuracyModifier)`, and
  first looks for a build whose multiplier is 0, which beats every other.
- `diagnose.ts` — why no build exists, in the order the user can act on: the budget (naming the
  cheapest complete build; the pinned parts nobody prices, when unpinning them gives a build of
  known price; the other pins to lift, when only dropping those does; or else the profile, as the
  failure's `cause`), the pins (naming the ones the build that breaks the fewest breaks, found
  with the pins made soft: a pinned part still sits at its own path), a required slot nothing obtainable fills, parts that come only with the gun and are needed more
  often than any way to buy it supplies them, or parts that cannot be fitted together.
  Needs no build meets, then locks no build keeps, are named after the pins and before the
  required slots: each one that is enough to undo alone, or else a set to undo together. Parts
  left out that every build needs come next.
- `find-build.ts` — `findBuild`. Each limit becomes a price per point on the figure it limits
  (Lagrangian rates), so the frontier DP can answer for one mix of price and figures; `mix.ts`, a
  small simplex, sets the rates from the builds found so far, and what is left is settled by
  branching on parts. `needs` are bits the DP carries (`frontier.ts`, `relaxed.ts`), at most 31.
- `pins.ts` — which pins the build keeps, and why it drops the rest.

A **pin** and a **lock** differ in what they promise. A pin is kept only if the build still has
its path; a lock always is, so whatever holds the locked part must have the slots for it. A
locked part skips the availability gate. One nobody sells the profile, at no known price, counts
as nothing toward the price and the budget, and the result names it in `unpricedLocks`.

Prices follow `@tarkov/data`'s `buildPriceUnder` rule: the weapon by its cheapest path plus
every part that path does not supply. An unknown price never fits a budget, and ranks after any
known one.

## What it assumes of the data

`pnpm verify:upstream` checks each of these against the live document:

- the slot graph has no cycle (the DP throws on one);
- no build can hold two parts that set dispersion (the DP throws on one);
- `centerOfImpact` is never negative, so for every barrel a higher summed `accuracyModifier` is a
  lower MOA;
- a build's summed `accuracyModifier` stays inside (−1, 1), so no MOA is negative;
- no build passes `PACKED_LIMITS`, the most parts, recoil and roubles `leastRecoil` can rank exactly.

The max-accuracy objective is exact for MOA as `weaponSpec` computes it, but the
`(1 − Σ accuracyModifier)` factor itself **has no upstream oracle**: upstream's preset `moa` leaves
accuracy modifiers out, so nothing confirms the factor matches the game.

## Conventions

- **Pure functions.** Same inputs, same output. The only clock read is `Date.now()` against the
  `timeoutMs` safety net (default 2 s), which returns `timeout` with no partial build. The
  optional `onProgress` callback observes how many candidate builds the run has checked; it
  never changes the result. The Builder runs `optimize` and `leastRecoil` in a Web Worker
  (`apps/web/src/features/builder/auto-build/auto-build.worker.ts`).
- **Tests:** unit tests per module; `work.test.ts` holds a run of levels to a count of points
  paired, which is the same on every machine; `solve.property.test.ts` checks 400 random problems against
  a brute-force oracle; `optimize.property.test.ts` does the same from upstream-shaped records,
  with and without locks, mixed goals, needs and left-out parts; `goldens.test.ts` runs real
  M4A1, AKM and RSASS records (`src/__fixtures__/goldens.json`, written by
  `scripts/optimizer-goldens.ts`) and pins the optima an independent MILP found;
  `find-build.property.test.ts` checks `findBuild` on 500 random weapons against a brute-force
  oracle. Coverage is enforced at 100% lines, branches, functions and statements.
- **No React.** UI integration lives in `apps/web/src/features/builder/`: `auto-build/` for
  `optimize` and `leastRecoil`, `quest/` for `findBuild`.

## Out of scope

- Fetching game data (that's `@tarkov/data`).
- Stat computation (that's `@tarkov/ballistics` — the result's `stats` come from `weaponSpec`).
- UI / React / dialogs (that's `apps/web`).
- Caching or persistence — callers handle that.
