# TarkovGunsmith

**A weapon builder for Escape from Tarkov that knows what you can buy.**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![CI](https://github.com/UnderMyBed/TarkovGunsmith/actions/workflows/ci.yml/badge.svg)](https://github.com/UnderMyBed/TarkovGunsmith/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/UnderMyBed/TarkovGunsmith)](https://github.com/UnderMyBed/TarkovGunsmith/releases)

🔗 **[Try it live →](https://tarkov-gunsmith-web.pages.dev)**

![The build page: an M4A1 laid out as its parts, with its stats and the parts that fit](./docs/assets/hero.png)

## What it does

- **Home (`/`)** — your next raid and what to take, what to keep if you find it, what to build in the hideout, and what each of your builds costs and should be loaded with.
- **Weapon builder (`/builds`)** — pick a gun, fit parts that go on it, and see what each one changes before you fit it. Your builds are kept in your browser.
- **Ammo (`/ammo`)** — pick a gun and the armor you're up against, and see the best round you can buy now and what to work toward.
- **Quests (`/quests`)** — add the quests you have, pick a map, and see what to do there, what to take and what to keep if you find it.
- **Hideout (`/hideout`)** — set your station levels, and see what to build next, which items to get for it and what to craft while you're away.
- **Maps (`/maps`)** — see where your quests, the ways out and the bosses are on each map, tick steps off, and what to bring.
- **Your profile (`/profile`)** — set your level and traders once, and every page shows what you can buy.
- **Auto build** — say what the gun must have, what to spend and which parts to keep or leave out, and see the best builds from least recoil to most ergonomics.
- **Buy list and Gunsmith quests** — see everything left to buy for a build and who sells it, and check a build against a quest or have one found that passes.
- **Compare (`/builder/compare`)** — put two builds side by side: their stats, and the parts that differ.
- **Share builds** — every build gets a short URL. Send it to your squad. Import on any device.

## Try it

Open **[https://tarkov-gunsmith-web.pages.dev](https://tarkov-gunsmith-web.pages.dev)** — no login, no install.

Set your level and traders on the first page, or start at `/builds`: pick a gun and start swapping parts.

## Run it locally

```bash
pnpm install
pnpm dev
```

That brings up the SPA at `http://localhost:5173` plus the `builds-api` Worker on `http://localhost:8788`. For fresh-clone setup (env files, seeded demo builds), see [`docs/operations/local-development.md`](./docs/operations/local-development.md).

## Contribute

Yes please — bug reports, data corrections, small fixes, new features. Good first issues are tagged [`good first issue`](https://github.com/UnderMyBed/TarkovGunsmith/labels/good%20first%20issue). Full contribution guide: [`CONTRIBUTING.md`](./CONTRIBUTING.md).

## How this project is built

This repo is developed collaboratively with [Claude](https://claude.ai/code), using a TDD → review → PR flow documented in [`CLAUDE.md`](./CLAUDE.md) (the maintainer handbook). Contributors are welcome to use any workflow they prefer — adopting the Claude workflow is never required to submit a PR.

## Acknowledgments

Original [TarkovGunsmith](https://github.com/Xerxes-17/TarkovGunsmith) by [Xerxes-17](https://github.com/Xerxes-17). Game data from [`json.tarkov.dev`](https://json.tarkov.dev/endpoints) by [`the-hideout`](https://github.com/the-hideout). Full credits: [`ACKNOWLEDGMENTS.md`](./ACKNOWLEDGMENTS.md).

## License

[MIT](./LICENSE). _Escape from Tarkov, the EFT logo, and related marks are trademarks of Battlestate Games Limited. This project is an unofficial, fan-made community tool and is not affiliated with, endorsed by, or sponsored by Battlestate Games._
