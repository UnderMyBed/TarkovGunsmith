# Builder snapshot, ammo, quest, hideout and map data

The site reads its game data from files generated on every build of `apps/web`, not from
`json.tarkov.dev` at runtime. The decision and its reasons are in
[ADR-0004](../adr/0004-builder-snapshot.md).

| File                          | Holds                                                                                                                                                                                                                                                                                     | Read by                                              |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| `/data/builder-snapshot.json` | Buildable weapons, every part a weapon's slots reach, the slot graph, each weapon's presets, every offer without its price, traders, the quests a profile can mark done, the Gunsmith quests' build rules, which parts are suppressors, foregrips, lights and iron sights, and `dataAsOf` | The SPA (Builder, Compare) and the OG card Functions |
| `/data/builder-prices.json`   | The prices of those offers, as of the same documents                                                                                                                                                                                                                                      | The OG card Functions only                           |
| `/data/ammo.json`             | Every round but the signal flares, each way to get one with its price, the vests that protect the chest and the plates they take, and each buildable gun's caliber                                                                                                                        | The SPA, when a page asks for it (`useAmmoData`)     |
| `/data/quests.json`           | Every quest of both sides: its steps with their maps, items, keys and gear, what it waits for, what fails it, and what it gives and opens                                                                                                                                                 | The SPA, when a page asks for it (`useQuestData`)    |
| `/data/hideout.json`          | Every station: what each level takes and gives; the crafts; and every item they name, with who sells and buys it                                                                                                                                                                          | The SPA, when a page asks for it (`useHideoutData`)  |
| `/data/maps.json`             | Every map: its drawing; its ways out, bosses and locks in each game mode; its transits and hidden stashes; and where quest steps are done                                                                                                                                                 | The SPA, when a page asks for it (`useMapData`)      |
| `/data/site.json`             | How many guns, rounds, quests, stations and maps the files above hold, and the maps by name                                                                                                                                                                                               | The SPA, when a page asks for it (`useSiteData`)     |

The SPA prices the Builder's offers from live data: a Web Worker fetches the raw `items` document
(no translations) and posts back only the price fields of the snapshot's ids, so the parse never
runs on the main thread. The hideout's items are priced the same way (`useHideoutPrices`), in a
table of their own. Each table loads when a page first reads it. It is fetched again only once it is
more than an hour old and the window regains focus or a page that reads it mounts; nothing polls.
Each load is one request: the browser's HTTP cache answers when the last fetch from upstream was
within the hour (the SPA keeps that time in `localStorage`), and otherwise the request goes out with
`no-cache`. If that request fails, a second one asks the HTTP cache for whatever copy it holds,
within 5 s; the prices then show that copy's age. A share card is cached for 30 days, so it prices
from the release-time file.

`dataAsOf` is the newest `updated` timestamp in the items document. Upstream refreshes some item
every few minutes, so in practice it is when the snapshot was taken, not when the game last
changed. The Builder's pages show the date.

## Where the data comes from

`apps/web/scripts/builder-snapshot.ts` writes the files into `apps/web/public/data/`
(gitignored), which Vite copies into `dist/`. It runs first in `pnpm --filter @tarkov/web build`
and `pnpm --filter @tarkov/web dev`. `TARKOV_SNAPSHOT_SOURCE` picks the documents; when it is
unset, each script has its own default:

| Value      | Documents                                                | Default for                 | Also used by                      |
| ---------- | -------------------------------------------------------- | --------------------------- | --------------------------------- |
| `fixtures` | The captures in `packages/tarkov-data/src/__fixtures__/` | `build` (CI, the e2e suite) | Offline local dev                 |
| `upstream` | Live `json.tarkov.dev`                                   | `dev` (`pnpm dev`)          | The release deploy (`deploy.yml`) |

Each file records its `source`. The deploy asserts `"source": "upstream"` on every file before
deploying; the post-deploy smoke job asserts it again on those the SPA loads. Against
upstream, each request times out after 60 s, and a failure to connect or a 5xx response is
retried once; a failure while reading a response body is not. Every translation document
upstream lists paths for is required, and must be a non-empty `data` object: without
`items_en`, every name would ship as its translation key.

A fixture build holds only the captured weapons: the M4A1, the PM and the golden TT-33.

```bash
pnpm dev                                                            # live data
TARKOV_SNAPSHOT_SOURCE=fixtures pnpm dev                            # offline, on the captures
pnpm --filter @tarkov/web snapshot                                  # fixtures
TARKOV_SNAPSHOT_SOURCE=upstream pnpm --filter @tarkov/web snapshot  # live
```

There is no automatic fallback: `pnpm dev` with upstream unreachable fails at the snapshot step
and says so. Use the `fixtures` override to work offline.

## When generation fails

Generation is strict for everything a file holds. The ammo, quest and hideout data have
their own sections below. For the snapshot, that is everything it holds or derives from:

- every trader and task, and their names (the snapshot keeps only the tasks that gate one of its
  offers or a round that a trader the profile tracks sells or barters, the Gunsmith quests and the
  quests before those, and fails when that is more than a profile can record, 1024);
- every Gunsmith quest: its guns, limits, parts, part types, level, traders and earlier quests;
- every buildable weapon, with its MOA, velocity, range and fire-rate fields, and its default
  ammo resolved to that cartridge's `shortName` and `initialSpeed` (a weapon whose default ammo
  is missing, or is not ammo, is drift);
- every part a weapon's slots reach, with its `updated` and `conflictingSlotIds`, and a scope's
  `zoomLevels`;
- the slots of every item a weapon reaches: `id`, `nameId` and `name` non-empty, `required` a
  boolean, and `filters.allowedItems` a list;
- every preset's `baseItem`, and the `normalizedName` of each preset of a weapon or part;
- every buildable weapon's presets: each must place into the slot graph, and a weapon with
  presets must have exactly one default;
- every offer on those: trader, quest gate, loyalty level and price fields;
- every barter rewarding one of them or a preset of one, and each of its ingredients;
- every trader offer of a round, and every barter rewarding one, for the quests they need.

Every item a weapon's slots reach must be a part, two copies of one seller's trader offer must
agree on price, and no name may still be a translation key. Records the Builder never reads
are not checked: special-slot weapons, part-typed items no weapon reaches, barters rewarding
anything else, and ingredients' own trader offers (an ingredient is valued at its flea price).

Built from upstream, the categories that make a part a suppressor, a foregrip, a light or an iron sight must
exist, and the snapshot must also meet `UPSTREAM_FLOORS` in
`packages/tarkov-data/src/snapshot/limits.ts`, because a renamed type or link makes rows
vanish rather than fail to parse:

| Count                                            | Floor | Live, 2026-12-30 |
| ------------------------------------------------ | ----- | ---------------- |
| Weapons                                          | 50    | 164              |
| Parts                                            | 2000  | 2335             |
| Offers selling a weapon or part through a preset | 150   | 303              |
| Barter offers                                    | 150   | 304              |
| Weapon presets                                   | 200   | 399              |
| Weapons with presets                             | 80    | 164              |
| Quest-gated trader offers and barters            | 45    | 90               |
| Gunsmith quests                                  | 13    | 27 (2026-12-30)  |
| Suppressors                                      | 45    | 92 (2026-12-31)  |
| Foregrips                                        | 30    | 65 (2026-12-31)  |
| Lights and lasers                                | 14    | 29 (2026-12-31)  |
| Iron sights                                      | 66    | 133 (2026-12-31) |

Any failure stops the build and lists every problem, one line each (the error message shows the
first 50):

```
upstream data no longer matches the site's schemas (2 problems):
  - items/<id> (ItemPropertiesBarrel): conflictingSlotIds: Invalid input: expected array, received undefined
  - items/<id>: buyFromTrader[0]: taskUnlock <id> is not in the tasks document
```

In the release deploy this fails the `pages` job's build step, before anything deploys; the
`builds-api` job waits on `pages`, so the Worker stays on the previous release too. To handle
it:

1. Run `pnpm verify:upstream` locally. It runs the same generation, floors and size budgets
   against live data, and prints the same problems.
2. Decide per problem whether upstream changed shape or sent a bad record.
   - **Upstream sent a bad record** and has since corrected it: re-run the failed Deploy
     workflow run (`gh run rerun <run-id> --failed`). It builds the same release from live
     data again.
   - **Upstream changed shape:** update the schema in `packages/tarkov-data/src/queries/` (and
     recapture the fixture per the fixtures README), ship it as a PR, and merge the next
     release PR, which deploys it.

## Size budget

Every Builder visit downloads the snapshot. `SNAPSHOT_BUDGET` in
`packages/tarkov-data/src/snapshot/limits.ts` is the one copy of the budget:

| Measure                              | Budget | Live, 2026-12-31 | Headroom | Why this number                                            |
| ------------------------------------ | ------ | ---------------- | -------- | ---------------------------------------------------------- |
| Gzip at level 8 (matches the edge's) | 300 KB | 277 KB           | 23 KB    | Bounds the download                                        |
| Raw                                  | 6 MB   | 2904 KB          | 3240 KB  | Bounds the main-thread parse (about 17 ms at today's size) |

The snapshot script fails the build when either is exceeded, so the release deploy's build step
is the hard gate. `pnpm verify:upstream` checks the same budget against live data on a schedule
as the early warning, and reports the time to parse and unpack it without gating on it.

Cloudflare Pages compresses the file itself on every request; the site cannot choose the settings.
The edge's gzip matches Node's at level 8 within 0.2%, so the budget is measured that way.
Browsers ask for brotli, which the edge sends 18% larger than its gzip for this file: 326 KB on
2026-12-31. Node's brotli is not a stand-in for the edge's: at quality 4 it came out a third smaller
on this file. To see what the live site sends:

```bash
curl -so /dev/null -w '%{size_download}\n' -H 'accept-encoding: br' https://tarkov-gunsmith-web.pages.dev/data/builder-snapshot.json
```

The file is small because it is packed: slots, offers and conflict lists name weapons and parts by
position in the sorted list of their ids, and an icon URL that follows from the id is left out.
`packages/tarkov-data/src/snapshot/packed.ts` writes and reads that form. To inspect the data, load
it through `parseBuilderSnapshot`, which returns it unpacked.

## Version

The snapshot and its prices carry `schema`, which `BUILDER_SNAPSHOT_SCHEMA` in
`packages/tarkov-data/src/snapshot/types.ts` must match. `ammo.json` has its own,
`AMMO_DATA_SCHEMA`, and so have `quests.json`, `QUEST_DATA_SCHEMA`, `hideout.json`,
`HIDEOUT_DATA_SCHEMA`, `maps.json`, `MAP_DATA_SCHEMA`, and `site.json`, `SITE_DATA_SCHEMA`, each in the `types.ts` of its folder. Bump
it with any change to the file shape. A tab opened before a deploy that changed it gets "Game data
was updated. Reload the page." rather than misreading the new file.

## Ammo data

`packages/tarkov-data/src/ammo-data/` builds `/data/ammo.json` from the same documents plus
`crafts` and `hideout`.

- A round's sources are its trader offers, barters and crafts. Prices are roubles per round at
  the time of the build; nothing refreshes them, so show them with `dataAsOf`.
- A barter or craft is priced from what it takes: each item at the cheaper of its trader offers
  and its flea price (unless it is banned from the flea). That is the day's average, or the lowest
  listing when there is none: a price that stands for a whole release must not follow one cheap
  listing. If an item has neither, as GP coins have not, the price is `null`. A craft's tools are
  handed back, so they are not counted. A price of 0 upstream is no price.
- Vests with the same short name, soft armor and plates are listed once, under the lowest id.
- A gun's caliber is that of its default ammo. A gun whose ammo upstream publishes no figures for
  (the RShG-2) is left out.

Strict for: every trader and task; every round held, and any ammo but a box or the RShG-2's rocket
that has no properties; every offer, barter and craft that gives one, with its seller, quest and
ingredients; every chest vest, its front slots and their materials; every plate those take; every
buildable gun's default ammo. Built from upstream it must also meet the floors and
size budget in [`limits.ts`](../../packages/tarkov-data/src/ammo-data/limits.ts).

## Quest data

`packages/tarkov-data/src/quest-data/` builds `/data/quests.json` from the same documents plus
`maps`. The file is packed like the snapshot; `parseQuestData` returns it unpacked.

- A "find" step and the "hand over" step for the same items and count are one step.
- Factory and Night Factory are one map, and so are the versions of Ground Zero and of The Lab.
  A map that only the step's text names counts too. Arena is known only that way.
- A quest may wait for a number of a list of quests (upstream's `questPool`). One held back by a
  game variable or a dialogue that upstream doesn't explain is marked `hidden`.
- Quests that share a name get what sets them apart in brackets.
- Upstream doesn't say what some steps ask the player to wear, nor what fails some quests. Those
  texts are written by hand, by upstream id, in `gear.ts` and `wording.ts`. The build warns of an
  id upstream no longer has: give the text its new id, or delete it.
- What a quest asks the player to sell is not listed.

Strict for every quest and every step, and each id they name. A type of step, requirement or status
that is not known is a problem: teach it to `read.ts`, and `steps.ts` where it is done. Built from
upstream, the file must also meet the floors and size budget in
[`limits.ts`](../../packages/tarkov-data/src/quest-data/limits.ts).

These only print a warning, in the build and in `pnpm verify:upstream`: a hand-written text nothing
uses, a skill without a name in `wording.ts` (shown by upstream's), a fail condition without words
there, and a quest without a wiki link.

## Hideout data

`packages/tarkov-data/src/hideout-data/` builds `/data/hideout.json` from the ammo data's documents,
and packs it like the snapshot; `parseHideoutData` returns it unpacked.

- The file holds no flea or trader offer prices: those are live. What a trader pays for an item is as
  old as the release.
- Crafts that only some editions of the game have are left out, and so are the Bitcoin Farm's and the
  Christmas Tree's.
- Only a craft part marked `tool` is handed back. One marked `functional` is used up.
- The flea market sells nothing below level 15, whatever level an item names.
- `flea.ts` holds that level and the fee's rate. `pnpm verify:upstream` compares them with upstream's.
- A level's money is listed apart from its items. A station's need of its own earlier level is left
  out, since it always holds.
- Quests have the names `quests.json` gives them.

Strict for every station, level and craft, and each id they name. The stations the site has a rule
for must be there (`stations.ts`). Built from upstream, the file must also meet the floors and size
budget in [`limits.ts`](../../packages/tarkov-data/src/hideout-data/limits.ts). A bonus without
words in `wording.ts` only prints a warning, and is left out.

## Map data

`packages/tarkov-data/src/map-data/` builds `/data/maps.json` from the quest data's documents and the
`maps` documents of `regular`, `pve` and `pvp-season`; `parseMapData` returns it unpacked.

- Every position is a share of its drawing and a floor. `drawings.ts` says how each drawing lies over
  the game's coordinates, kept by hand from tarkov.dev. A way out far off its drawing is left out with a
  warning: upstream may list it on the wrong map. More than three on one map fail the build: the
  drawing's alignment is then wrong.
- `exit-notes.ts` holds what upstream leaves out about ways out and transits, by map and name. The
  build warns of one that matches nothing any more: correct its name, or delete it.
- Ground Zero is the version for level 21 and up. Factory also has the night's bosses.
- The season has no ways out that need a PMC and a Scav together. A way out upstream has no name for
  takes the name of PvP's at the same place.
- A chance is that of at least one group. Groups a lever calls, and ones timed at or past the end
  of the raid, are not in it: upstream doesn't know when those come.

Every record of a map held must parse, in each mode. Of a map's other versions only the name is read.
A drawing whose map is gone fails the build, and so does a map without ways out, except Terminal.
Built from upstream, the file must also meet the floors and size budget in
[`limits.ts`](../../packages/tarkov-data/src/map-data/limits.ts).

These only print a warning:

- A key, or an item that lets a player in, that upstream has no record of is left out.
- A map that PvE or the season lacks has PvP's records there. One that PvP lacks is left out.
- A map without bosses in a mode is shown without them.
- When upstream answers 404 for the season's maps, `gameModes` leaves the season out, its records are
  PvP's, and its floors don't apply. Any other failure, and any of PvP's or PvE's, fails the build.

The drawings are in `apps/web/public/maps/`, under a license of their own. `apps/web/scripts/map-drawings.ts`
makes them again from tarkov.dev's.

## Presets

The snapshot's `presets` maps each weapon id to its upstream presets, placed into the slot graph:
the default first, then the rest in upstream's order. A preset's trader offers and barters are
already among its weapon's offers, tagged with the preset; its own flea listing is carried on the
preset as the listing's player-level gate (`flea`), or `null` when upstream flags the preset
`noFlea`, and priced from the preset's id.

Starting a build of a gun starts it from the default. A weapon without presets starts empty. Loading
a saved build, a v1 link or a comparison never applies a preset, and applying a preset from the
picker leaves a loaded build's orphaned parts listed until they are dismissed.

## Saved builds

A shared build may name an id the snapshot does not hold: a part gone upstream, or a real item
no weapon slot takes (a cartridge saved into a magazine slot). On load, the Builder moves such
ids off the weapon into the build's orphaned list, and the page says that a part is no longer in
the game. A build whose weapon is gone says so instead of opening.
