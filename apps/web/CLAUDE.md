# `@tarkov/web`

Vite + React SPA. Deploys to Cloudflare Pages. Consumes `@tarkov/ballistics`, `@tarkov/data`, `@tarkov/og`, `@tarkov/optimizer` and `@tarkov/ui`, and reaches the `builds-api` Worker through its own Pages Functions.

## What's in this package

- `src/main.tsx` — entry point, renders `<App />`.
- `src/app.tsx` — provider stack: `<QueryClientProvider>` → `<TarkovDataProvider>` → `<RouterProvider>`.
- `src/router.ts` — TanStack Router instance built from the auto-generated route tree.
- `src/route-tree.gen.ts` — **generated** by `@tanstack/router-plugin/vite` whenever `src/routes/` changes. Do NOT edit by hand.
- `src/routes/` — file-based routes (TanStack Router conventions: `__root.tsx`, `index.tsx`, etc.).
- `src/tarkov-client.ts` — the default `json.tarkov.dev` client instance the SPA uses.
- `src/styles.css` — `@import "@tarkov/ui/styles.css"` plus any app-specific styles. It also carries `@source not` directives for this app's test files and Playwright specs: Tailwind's auto-detection walks the Vite root, so without them a class named in an assertion string emits a real production rule.
- `src/styles.test.ts` — compiles the stylesheet in memory and asserts every `@tarkov/ui` primitive's classes have a matching rule. Regression guard for GitHub issue #162.

## Local dev

```bash
pnpm --filter @tarkov/web dev          # vite on http://localhost:5173
pnpm --filter @tarkov/web test         # vitest in node env
pnpm --filter @tarkov/web build        # tsc --noEmit + vite build → dist/
pnpm --filter @tarkov/web preview      # serve dist/ on http://localhost:4173
pnpm --filter @tarkov/web pages:dev    # wrangler pages dev (Pages emulator)
pnpm --filter @tarkov/web pages:deploy # wrangler pages deploy (manual deploy after `wrangler login`)
```

The SPA hits `https://json.tarkov.dev/regular/` directly (CORS is enabled upstream). The GraphQL API this project was built on went down in July 2026; see [ADR-0002](../../docs/adr/0002-json-api-migration.md). The Vite `server.proxy` config routes `/api/builds/*` → `localhost:8788` (builds-api).

## Deploy

Deploys to Cloudflare Pages via [`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml) when a release-please PR merges — the job gates on the head commit message starting `chore(main): release`, so ordinary feature merges stage changes on `main` without deploying. Production URL: `https://tarkov-gunsmith-web.pages.dev`.

The first CI deploy auto-creates the Pages project (`tarkov-gunsmith-web`). Manual deploy (rare):

```bash
wrangler login                              # one-time
pnpm --filter @tarkov/web build
pnpm --filter @tarkov/web pages:deploy
```

Full setup runbook: [`docs/operations/cloudflare-deploys.md`](../../docs/operations/cloudflare-deploys.md).

### Env vars on Cloudflare Pages

- `BUILDS_API_URL` (required in production) — URL of the `apps/builds-api` Worker (e.g. `https://tarkov-gunsmith-builds-api.<subdomain>.workers.dev`). Used by `apps/web/functions/api/builds/[[path]].ts` to proxy build save/load requests same-origin.
- Locally, set `BUILDS_API_URL=http://localhost:8788` in `apps/web/.dev.vars` (copy from `.dev.vars.example`) so `wrangler pages dev` can exercise the Pages Functions.

Production setup + verification + rotation commands live in [`docs/operations/local-development.md`](../../docs/operations/local-development.md#production-secrets-set-via-wrangler-not-committed).

## Conventions

- **File-based routes only.** Files in `src/routes/` become routes. The plugin generates `route-tree.gen.ts` automatically.
- **Page components get a route file.** A new feature (e.g. `/widgets`) gets `src/routes/widgets.tsx` with the route definition + page component inline, OR delegates to `src/features/<name>/`.
- **Parked pages.** Features hidden from the UI keep their page component in `src/features/<name>/` and a route file that only redirects to `/builds`. To un-park one, re-add `createFileRoute` with the component to its route file and add its nav entry in `__root.tsx`.
- **Your builds** are `src/features/builds/`. `saved-builds.ts` keeps each in its own `localStorage` entry (`tg:build:<id>`), so two tabs editing two builds never write over each other, with what a share link never carries: locks, the parts set aside, and what is ticked off the Buy list. `/builds/:id` saves every edit as it is made and writes nothing on opening; a change from another tab starts the editor again from what is stored. A stored build this version can't read is counted and left alone. `move-drafts.ts` runs before the first render and turns what the old Builder kept into saved builds. `backup.ts` is the backup file's format.
- **The profile** is `src/features/profile/`, over `usePlayerProfile`. With none set, everything counts as unlocked (`gate` is `null`) and pages say so (`ProfileNotice`).
- **A shared build** (`/builder/:id`, `shared-build-page.tsx`) is read-only. It is checked against the reader's profile, or the author's when the reader has none, and is changed by saving a copy.
- **Page frames.** `__root.tsx` gives `<main>` no width or margins: a page sets its own, normally with `PAGE` (`src/features/nav/page.ts`).
- **Compare** (`/builder/compare`, `src/features/builder/compare/`) is read-only: two builds, their stats and the parts that differ. A side is one of the player's builds, read from storage as it stands, or any other build held whole; both sides are kept in `sessionStorage` (`compare-sides.ts`), which is how the build page and Auto build hand it theirs. `/builder/compare/:pairId` shows a shared pair, and picking another build there moves on to `/builder/compare`. `compare-figures.ts` holds what it says.
- **The build page** is `src/features/builder/bench/`: `bench.tsx` composes it, `part-zones.tsx` lays the parts out the way they sit on the gun (a shared build uses it too), and the `.ts` modules hold the rules (which area a slot belongs to, how the zones share the width, what a swap costs, what the build price covers, what is wrong with a build), and `useBuilderState.ts` holds the build with its undo history. One column (`useNarrowLayout`) shows the parts and the panel in turns. `src/test/m4a1-24.ts` is the 24-part M4A1 it is designed against, and unit tests and Playwright both use it.
- **Auto build** is `src/features/builder/auto-build/`, the build page's second tab. `auto-build.worker.ts` runs `@tarkov/optimizer` once per goal (`goals.ts`: eleven mixes of ergonomics and recoil, then the lightest and the most accurate) and posts each answer as it is found; `use-auto-build.ts` starts and stops it; `curve.ts` turns the answers into the chart and its picks. A pick is priced by `priceBench`, the stats strip's own rule, so its price is the one the strip shows once it is used; that can be over a budget the solver kept to, and the card then says why.
- **The Buy list** is `src/features/builder/buy/`. `buy-plan.ts` prices what is not ticked yet; with nothing ticked its total is the stats strip's. Ticks count items, not slots, so they outlive a swap. The first one fixes how the gun is bought: a way that turns cheaper later is offered, never taken by itself. Ticks are stored beside the build (`saved-builds.ts`), not in it, so a share link never carries them and undo never touches them.
- **The Quest check** is `src/features/builder/quest/`, over the Gunsmith quests in the snapshot (`useGunsmith`). The tab shows only for a gun some quest asks for. It judges what the build's parts and figures can answer, and lists durability and size as things to check in the game. While the build fails, `passing-build.tsx` looks for one that passes: `quest-build.ts` puts the quest to `@tarkov/optimizer`'s `findBuild`, `find-build.worker.ts` runs it, and the answer opens as a new build. It says no build can pass only when `findBuild` proved it.
- **Data via `@tarkov/data` hooks.** Never call `fetch` or the JSON API directly from a route file.
- **UI via `@tarkov/ui` primitives.** Shadcn-CLI inline if a primitive isn't there yet, then extract upstream in a follow-up.
- **`src/route-tree.gen.ts` is generated.** Excluded from coverage, formatting will rewrite it as needed.

## E2E tests (Playwright)

Smoke-level Chromium tests live at `apps/web/e2e/`. Run:

- `pnpm --filter @tarkov/web test:e2e:install` — first-time browser install.
- `pnpm --filter @tarkov/web build` — **required before the line below.** Playwright's `webServer` runs `wrangler pages dev dist`, which serves the built output. `playwright.config.ts` checks for `dist/index.html` while the config is still evaluating, so an unbuilt tree stops immediately with the command that fixes it.
- `pnpm --filter @tarkov/web test:e2e` — run the suite.

Playwright starts two webServers: `wrangler pages dev dist` on 4173 and the builds-api Worker on 8787. CI runs the suite as part of the `Typecheck • Lint • Format • Test` job after build. Every route must be represented in `ROUTES` inside `e2e/routes.ts`, which `smoke.spec.ts` loads at desktop width and `phone.spec.ts` at 390 px. Any new route added to `__root.tsx` nav must also be added there.

Each server writes wrangler's full debug log (every level, unlike its terminal output) to a per-run directory, `$TMPDIR/tarkov-e2e-logs-*/`, which is kept after the run. Global setup watches both ports for the whole run: if a server stops accepting connections, the run stops with a banner that names the server and prints the tail of its log, instead of failing every remaining test with `ERR_CONNECTION_REFUSED`. See `e2e/dev-servers.ts`.

**No spec may depend on a live third party.** Game data is served from the captures in `packages/tarkov-data/src/__fixtures__/`, not from `json.tarkov.dev`:

- Import `test` / `expect` from `./upstream.js`, never from `@playwright/test`. That module intercepts the browser's upstream calls, stubs the `assets.tarkov.dev` image CDN, and **fails the test** on any other live host the page reaches, naming the URL.
- The build generates the Builder snapshot (`/data/builder-snapshot.json`, `/data/builder-prices.json`) from the same captures — `scripts/builder-snapshot.ts`, `TARKOV_SNAPSHOT_SOURCE` defaulting to `fixtures`. The SPA and the OG Pages Functions read it, so neither reaches upstream for it. See `docs/operations/builder-snapshot.md`.
- Google Fonts is the one allowed live host — the font tests below assert the real `<link>` resolves.
- Because the data is fixed, assertions are exact. `expect(rows).toBeGreaterThan(50)` against whatever upstream shipped that morning is not a contract; derive the number from the capture (`fixtureItemCount`) or from the shared constants in `upstream.ts`.

Live-upstream drift is checked separately by `pnpm verify:upstream`, on a schedule — `.github/workflows/upstream-contract.yml`, deliberately not in CI.

Fonts are guarded by a separate test using `document.fonts.check("1em <Family>")`. If you change the font stack, update that test.
