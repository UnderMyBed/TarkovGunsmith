# Upstream fixtures

Trimmed captures of `json.tarkov.dev/regular/{items,tasks,traders,barters,crafts,hideout,maps}` and
their `_en` siblings, and of the `maps` of `pve` and `pvp-season`, taken 2026-08-18 unless noted below. `barters-sample.json`, and the presets,
signal items and barter ingredients added to `items-sample.json` alongside it, were captured
2026-10-16. Each `*-sample.json` is `{ document, lang }` — `document` is the raw upstream envelope
(`{ data, translations }`), `lang` is the subset of the `_en` map those records need.

They exist so the suite does not depend on upstream being reachable. The GraphQL API this project
used to call went down for over a month; tests that need a live API stop being tests the moment
that happens.

Three consumers read them: this package's unit tests via `client.ts`; every `apps/web` build
other than the release deploy, which generates the Builder snapshot, ammo, quest, hideout and map data from them
(`apps/web/scripts/builder-snapshot.ts`); and the Playwright suite via
`apps/web/e2e/upstream-fixtures.ts`, which serves the raw envelopes to the browser. Trimming an
item out of `items-sample.json` can therefore empty a picker in an e2e spec —
`apps/web/e2e/upstream.ts` documents which content the specs depend on. Snapshot generation is
strict, so an item the captures add must match its schema in full or every build fails.

`items-sample.json` deliberately includes item types the selectors must _reject_ as well as ones
they must accept — a grenade, a helmet and an armor attachment alongside ammo, armor, weapons and
every slot-attachable part type (weapon mods, barrels, scopes, magazines) — so a selector that is
too permissive fails rather than passing quietly. The SP-81 signal pistol and an RSP-30 cartridge
are `ItemPropertiesWeapon` items the weapon list must reject.

The M4A1's parts are chosen to exercise the slot graph and its conflicts with real data: a barrel's
required gas block (the DD MK12 low-profile gas block) sits four levels deep, the Aeroknox AX-15
10.5" handguard and the 10.3" barrel are a one-directional `conflictingItems` pair, and the
Aeroknox AX-15 4" handguard blocks the A2 20" barrel's muzzle, gas-block and launcher slots through
`conflictingSlotIds` — which the M4A1 front sight gas block, fitting both the 10.3" and the A2
barrel, makes reachable by swapping barrels.

`barters-sample.json` carries the barters behind the offer-resolution tests: the PM default
preset (Prapor LL1), two M4A1 preset barters (Peacekeeper and Mechanic LL2), a mod barter that
undercuts its cash gate (Badger latch, Mechanic LL1), a barter-only scope (ELCAN FDE) and a Ref
GP-coin barter. Every item those barters require is in `items-sample.json` with its flea price,
except GP coin, which has none upstream.

Every part the five weapon presets in `items-sample.json` list (the PM default, the M4A1
Carbine default, the M4A1 SOPMOD II, the M4A1 2k17 NY and the golden TT-33's default) is in the capture too, so
`selectWeaponPresets` places all five. The golden TT's preset is sold only on the flea
market, which is what `preset-seed.test.ts` reads it for. The preset parts also widen the
M4A1's and PM's slot options in the e2e suite.

Added 2026-10-16 with the Builder snapshot's strict generation, which requires every captured
offer's quest lock to resolve: the tasks "I Need More Power" (`5a03296886f774569778596a`), "Night
Sweep" (`60e71c11d54b755a3b53eb65`) and "Gunsmith Master - Part 7" (`5b477f7686f7744d1b23c4d2`),
which captured offers are locked behind; and the PVS-7 Wilcox adapter (`5c11046cd174af02a012e42b`), a
helmet mount — part-typed, flea-priced, and reached by no weapon slot — for the barter-ingredient
tests.

Every captured weapon's default ammo is in the capture, because the snapshot generator resolves
each weapon's `defaultAmmo` to that cartridge's `shortName` and `initialSpeed` and treats a
missing one as drift: the PM's 9x18mm PM P gzh (`573719762459775a626ccbc1`) and the TT's 7.62x25mm
TT P gl (`5736026a245977644601dc61`), captured 2026-10-17.

Captured 2026-12-30 for the ammo data, with `crafts-sample.json`:

- every 5.56x45, 7.62x39 and 12 gauge round, the 40x46 M386, and the .308 ME;
- the 26x75 Yellow flare, which the generator must leave out;
- the vests PACA and DRD (soft armor only), AVS (soft armor and plates) and Hexgrid (plates only),
  and every plate that a captured vest takes;
- every barter and craft that gives a captured round, the quests that open one, and what they
  take;
- the quest "Psycho Sniper", which opens a round in `preset-oracle-sample.json`.

Captured 2026-12-30 for the quest data, with the prestige levels in `tasks-sample.json`:

- the quests a player has part-way through, and every quest before them;
- quests that fail each other (the Chemical line, both Battery Changes), that wait for a failed or
  an accepted one (Loyalty Buyout, Big Customer), and that share a name (the New Beginnings);
- a quest of each side, one in Arena, one that asks for a low standing with Fence, and one that
  lists a hand-over before its find (Vitamins);
- "Chemical - Part 1", recaptured 2027-01-01 with the eight missing quests of the nine it waits for
  three of: upstream then named that list (`questPool`) in place of a game variable. Quests
  captured before then keep their `globalVariable`, as two live quests still do;
- every item, station and trader they name. An item only a quest names has no fields but its id and
  names, and `types` if it is a key. A part that a captured gun takes is captured in full, for the Builder.

Fields nothing reads are left out of those quests, as are all but three items of a sale.

Captured 2026-12-30 for the hideout data:

- every station and level in `hideout-sample.json`, without the description of a level and the
  `passive` and `production` marks of a bonus, which nothing reads;
- 35 more crafts, chosen to cover each rule: parts handed back and parts that only have to work, guns,
  a fraction of a filter, ones a quest opens or that take a quest's item, one that takes what nobody
  sells, ones from 2 minutes to over a day, what an upgrade needs found in raid, and the three the
  generator leaves out (an edition's, the Bitcoin Farm's and the Christmas Tree's, whose
  items need not be captured);
- every item those levels and crafts take or make, and the currencies, with names, prices, offers
  and buyers only. They have no `updated`, so they don't date the other data, and no `properties`, so
  the Builder and the Ammo page don't take them for guns or parts. The Adrenaline injector's offer
  behind "Athlete", a quest not captured, is left out.

Captured 2027-01-01 for the map data:

- `maps-sample.json`, `maps-pve-sample.json` and `maps-season-sample.json`: every map, with the fields
  that are read. The other versions of Ground Zero and The Lab have their names only, and Night Factory
  its bosses too. Of the containers, the hidden stashes and one of Customs' others are kept. Transits
  and containers are PvP's only, as the generator reads no others;
- the positions of the quests' objectives;
- every key, access item and currency those maps name, by id and names only. Upstream has no record of
  one of Terminal's access items (`67c033719dacd7c19f0f9f46`), so the build warns of it.

The captures have to stay closed: a round, vest, craft or quest added here needs the quests, plates,
ingredients and items it names added too, or the generators report them as missing.

`legacy-buy-for.json` pins what the offer resolver returned for the fixture weapons and parts
captured before offers were split from prices (main at `2b8c53b`, over these same captures).
`generate.test.ts` checks the snapshot against it. Regenerate it only when a capture changes
those items' offers, and from the pre-split resolver, never from the code under test.

`preset-oracle-sample.json` holds six upstream weapon presets with their base weapons and every
part they list, captured 2026-10-16, for `preset-oracle.test.ts`: the presets' own ergonomics and
recoil are the oracle the Builder's stat path must reproduce. It also holds the AKS-74UN's
default preset and its parts, from the same capture, because the snapshot generator requires
exactly one default for every weapon with presets.

Captured 2026-10-17 and added to it for the MOA oracle: the MP-133's Default and Tactical
presets, the Mossberg 590A1 Default and the MP7A1's Default and Wedge presets, with every part
they list, because their parts carry non-zero `accuracyModifier`s and upstream's `moa` leaves
those out. Every weapon in the file has its default ammo alongside it.

Captured 2026-12-30: the parts of a 24-part M4A1, the build the screens are designed against. It is
the "2k17 NY" preset (`5a32808386f774764a3226d9`, captured with it) plus flip-up front and rear sights and a
second optic, and it is written out in `apps/web/src/test/m4a1-24.ts`. The barters rewarding
those parts and the quest behind the MUR-1S's offer are in their own files' captures.

Captured 2026-12-30 for the Gunsmith quests: "Gunsmith - M4A1", and "Gunsmith Master" parts 1 to 9,
because part 9 asks for an M4A1 and the generator follows the quests before it. Parts 1 to 8 ask for
guns that are not captured, so the snapshot built from these captures leaves their rules out. The
parts part 9 asks for came with it: the NT4 suppressor, and the REAP-IR scope with the UNV mount it
sits on.

**Refresh** by re-capturing from `json.tarkov.dev` when upstream shapes change, keeping the
accept/reject mix above intact. `scripts/verify-upstream-contract.ts` checks these fixtures
against live upstream and is the fastest way to find out that a shape has moved.
