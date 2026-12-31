# `@tarkov/og`

Server-side rendering of 1200×630 Open Graph card PNGs for TarkovGunsmith
share URLs. Pure-TS, runs in both Node and Cloudflare Workers — satori for
JSX → SVG, `@resvg/resvg-wasm` for SVG → PNG.

## What's in this package

- `src/build-card.tsx` — JSX for the build card (layout C).
- `src/pair-card.tsx` — JSX for the pair card (layout A — mirror split).
- `src/hydrate.ts` — `hydrateBuildCard` / `hydratePairCard` — pure view-model
  builders. The caller passes the weapon as `adaptWeapon` output and the placed parts as
  `adaptMod` output, one per filled slot, and the stats are `weaponSpec` over them: the
  Builder's own call, so the card cannot disagree with it.
- `src/render.ts` — `renderPng(jsx, fonts, { width, height })`.
- `src/fonts.ts` — `loadFonts()` reads the bundled `.ttf` files.
- `src/colors.ts` — Graphite hex constants mirroring the SPA tokens.
- `src/drawable.ts` — `drawableText(text, fonts)` drops the characters no bundled font has.
- `src/truncate.ts` — single-line headline truncate with `…`.
- `src/__test-utils__/svg.ts` — shared test helpers: `renderSvg()` forces
  `embedFont: false` so text survives as `<text>` in the SVG; `textContent()`
  concatenates all `<text>` inner content so multi-word assertions work.
- `assets/fallback-card.png` — pre-rendered `Build not found` card, served by
  the Pages Function on KV-miss / render failure.
- `fonts/` — the five `.ttf` files satori loads at render time.
- `scripts/build-fallback-png.tsx` — regenerate the fallback; run manually.

## Conventions

- **Satori supports inline styles only.** No className, no CSS. All layout is
  flex with absolute positioning. Every `<div>` with children needs an
  explicit `display` property (satori rejects divs that look like both a
  block and a text container).
- **Boxes size like CSS.** `box-sizing` is `content-box` and `border-style` is `none` unless
  set, so an element with both a border and a fixed size needs `boxSizing: "border-box"` to
  keep that size.
- **Pure functions.** `hydrate.ts` takes rows, not API clients. The Pages
  Function does the fetch; this package never touches the network (except
  satori's font loads, which resolve locally via `fs` or `fetch`).
- **Palette fidelity.** Colors and font names MUST match
  `packages/ui/src/styles/index.css`. If the SPA palette or `<link>` font
  stack changes, regenerate `assets/fallback-card.png` via
  `pnpm --filter @tarkov/og run build:fallback`, then `src/embedded.ts` (which
  embeds that PNG) via `pnpm --filter @tarkov/og run build:embedded`.
- **Type follows the SPA's rules, not its tokens.** Satori only understands
  inline style objects with literal values — the same limitation that keeps
  `colors.ts` a hand-copied hex mirror — so `build-card.tsx` and
  `pair-card.tsx` cannot use the `--text-*` sizes in
  `packages/ui/src/styles/index.css`. Their `fontSize` numbers are
  hand-picked for a 1200×630 card. They keep the SPA's type rules: Chivo for
  labels and headings in sentence case with no letter-spacing, Azeret Mono for
  numbers, Bungee for the wordmark only. The cards bundle Chivo at 700 only, so
  card labels are bold. A redesign that changes those rules needs a manual pass
  over both card layouts; nothing catches that drift automatically.
- **A build name can hold any character.** `buildCard` passes it through `drawableText`, because
  satori draws a character no font has as the last font's missing-glyph shape. Chivo has no
  Cyrillic, so satori falls back to Golos Text for it; that file is a Cyrillic-only subset, which
  keeps it from changing how any Latin text or `₽` is drawn. Any other user-written text added to
  a card needs `drawableText` too.
- **No DOM.** This package runs in Workers; no `window`, no `document`.

## Testing notes

Satori defaults `embedFont: true`, which rasterizes all glyphs into `<path>`
elements — no literal text survives the SVG. Snapshot tests pass
`embedFont: false` via `renderSvg()` in `__test-utils__/svg.ts` so regexes
can match expected strings. Satori also emits one `<text>` element per
word-run, so multi-word assertions go through `textContent()` which
concatenates the inner content of all `<text>` nodes.

## Local dev

```bash
pnpm --filter @tarkov/og test           # vitest
pnpm --filter @tarkov/og build          # tsc
pnpm --filter @tarkov/og run build:fallback  # regenerate the fallback PNG
```

## Runtime notes

- First `renderPng()` call per Node / isolate pays a wasm init cost (~200 ms
  in Node, variable in CF Workers). Subsequent calls in the same isolate
  skip it.
- `loadFonts()` memoizes per-isolate; safe to call in a tight loop.
- Two wasm binaries: `@resvg/resvg-wasm/index_bg.wasm` and `satori/layout.wasm`. Workers
  refuse to compile wasm from bytes at runtime, so the Pages Functions import both as
  `WebAssembly.Module` bindings and pass them to `initRenderer({ resvg, layout })`.
- `render.ts` must import `satori/standalone`, not `satori`: the default build compiles an
  inlined copy of its layout wasm, which fails on Workers and passes in Node. Only the `/og/*`
  e2e specs, which run under `wrangler pages dev`, catch that.
- `apps/web` depends on `satori` only for `layout.wasm`. Keep its range equal to this
  package's, because the binary has to match the JS that drives it.
- In Node, `renderPng` reads both files itself via `createRequire` + `fs.readFile`, because
  Node's native wasm-ESM loader can't resolve resvg-wasm's `wbg` imports.
