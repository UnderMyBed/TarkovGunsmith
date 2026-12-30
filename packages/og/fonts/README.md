# Fonts

Font files for the Open Graph card renderer. Satori needs `ArrayBuffer`s at
render time; fetching at runtime inside a Cloudflare Worker is unreliable, so
these files are bundled alongside the Pages Function.

Except for Golos Text, these must stay in sync with the Google Fonts `<link>` in
`apps/web/index.html`. If that link changes, re-run the download below and
regenerate `assets/fallback-card.png`.

| File                         | Family      | Weight | Source                       |
| ---------------------------- | ----------- | -----: | ---------------------------- |
| `Bungee-Regular.ttf`         | Bungee      |    400 | Google Fonts CSS API         |
| `Chivo-700.ttf`              | Chivo       |    700 | Google Fonts CSS API         |
| `AzeretMono-500.ttf`         | Azeret Mono |    500 | Google Fonts CSS API         |
| `AzeretMono-700.ttf`         | Azeret Mono |    700 | Google Fonts CSS API         |
| `GolosText-700-cyrillic.ttf` | Golos Text  |    700 | Google Fonts CSS API, subset |

Golos Text downloaded 2026-12-30, the rest 2026-04-21. All are licensed under the SIL Open Font
License 1.1. Golos Text declares no Reserved Font Name, so a subset may keep the name; its licence
is in `GolosText-OFL.txt`.

Golos Text draws the Cyrillic letters the other fonts lack. The SPA does not load it: there the
browser falls back to a system font.

## Regeneration

Resolve the current `.ttf` URLs from Google Fonts (the CSS varies by version):

```bash
curl -sS -A "Mozilla/5.0" \
  "https://fonts.googleapis.com/css2?family=Bungee&family=Chivo:wght@700&family=Azeret+Mono:wght@500;700&display=swap" \
  | grep -oE "https://[^)]+\\.ttf"
```

Then `curl -sSL -o <local>.ttf "<url>"` each one.

Golos Text is cut down to Cyrillic and its combining marks, about a third of the full file:

```bash
curl -sS -A "Mozilla/5.0" "https://fonts.googleapis.com/css2?family=Golos+Text:wght@700" \
  | grep -oE "https://[^)]+\\.ttf"   # then download it as GolosText-700.ttf
uvx --from fonttools==4.60.1 pyftsubset GolosText-700.ttf \
  --unicodes="U+0300-0308,U+030B,U+0400-04FF" \
  --layout-features=kern,mark,mkmk,ccmp,locl --no-hinting \
  --output-file=GolosText-700-cyrillic.ttf
```

After changing any font, run `pnpm --filter @tarkov/og run build:embedded`: the Pages Functions
draw from the embedded copies.

See `scripts/build-fallback-png.ts` — the fallback PNG is re-rendered from
these font files plus the card JSX whenever the design changes.
