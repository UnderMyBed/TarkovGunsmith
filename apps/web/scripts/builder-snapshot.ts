/**
 * Writes the site's game data into `public/data/`, where Vite copies it into the deploy:
 *
 *   - `builder-snapshot.json` — weapons, parts, slots and unpriced offers; the SPA loads it.
 *   - `builder-prices.json`   — prices as of the same documents; only the OG card Functions
 *                               read it.
 *   - `ammo.json`             — rounds and how to get them, vests, plates and guns; the SPA
 *                               loads it for the Ammo page.
 *   - `quests.json`           — every quest, its steps, needs and rewards; the SPA loads it for
 *                               the Quests page.
 *   - `hideout.json`          — every station, what its levels take and give, and the crafts; the
 *                               SPA loads it for the Hideout page.
 *   - `maps.json`             — every map's ways out, bosses and locks in each mode, and where
 *                               quest steps are done; the SPA loads it for the Maps page.
 *   - `site.json`             — how many of each the files above hold, and the maps' names; the
 *                               SPA loads it for the home page.
 *
 * `TARKOV_SNAPSHOT_SOURCE` picks the documents:
 *
 *   - `fixtures` — the committed captures in `packages/tarkov-data/src/__fixtures__/`, served
 *     through the same client and translation merge as live data. The default for `build`, so
 *     CI and the e2e suite never depend on upstream being reachable.
 *   - `upstream` — live `json.tarkov.dev`. The default for `dev` (`--default-source=upstream`),
 *     and what the release deploy builds with. Each request times out, and a failure to
 *     connect or a 5xx response is retried once.
 *
 * Generation is strict: any record that no longer matches the schemas fails the build with
 * every problem listed, rather than shipping a file with rows missing. So does a file
 * over its budget (`SNAPSHOT_BUDGET`, `AMMO_BUDGET`, `QUEST_BUDGET`, `HIDEOUT_BUDGET`,
 * `MAP_BUDGET`); the release deploy runs this script, so the budgets are a deploy gate.
 *
 *   TARKOV_SNAPSHOT_SOURCE=upstream pnpm exec tsx scripts/builder-snapshot.ts
 *   pnpm exec tsx scripts/builder-snapshot.ts --default-source=upstream
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import {
  AMMO_BUDGET,
  buildAmmoData,
  buildBuilderSnapshot,
  buildHideoutData,
  buildMapData,
  buildQuestData,
  buildSiteData,
  createTarkovClient,
  fetchMapDocuments,
  fetchQuestDocuments,
  HIDEOUT_BUDGET,
  MAP_BUDGET,
  MODE_PATHS,
  packHideoutData,
  packMapData,
  packQuestData,
  packSnapshot,
  QUEST_BUDGET,
  SNAPSHOT_BUDGET,
  SnapshotDriftError,
  type GameMode,
  type SnapshotSource,
  type TranslatingClient,
} from "@tarkov/data";
import { upstreamFixtureBody } from "../e2e/upstream-fixtures.js";
import { shortName } from "../src/features/quests/book.js";
import { createRetryingFetch } from "./upstream-fetch.js";

const UPSTREAM = "https://json.tarkov.dev";
const OUT_DIR = new URL("../public/data/", import.meta.url);

function isSource(value: string): value is SnapshotSource {
  return value === "fixtures" || value === "upstream";
}

/** `TARKOV_SNAPSHOT_SOURCE` if set, else `--default-source=…`, else `fixtures`. */
function chooseSource(): SnapshotSource {
  const flag = process.argv.find((a) => a.startsWith("--default-source="));
  const fallback = flag === undefined ? "fixtures" : flag.slice("--default-source=".length);
  const value = process.env.TARKOV_SNAPSHOT_SOURCE ?? fallback;
  if (isSource(value)) return value;
  throw new Error(`the snapshot source must be "fixtures" or "upstream", got "${value}"`);
}

/** A fetch that answers every upstream resource from the committed captures. */
const fixtureFetch: typeof fetch = (input) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const body = upstreamFixtureBody(new URL(url).pathname);
  return Promise.resolve(
    body === null
      ? new Response(`no capture for ${url}`, { status: 404, statusText: "Not Found" })
      : new Response(body, { status: 200, headers: { "content-type": "application/json" } }),
  );
};

const kb = (bytes: number) => `${(bytes / 1024).toFixed(0)} KB`;

/** Write one file and report its size; returns the raw and gzip (as the edge serves it) byte counts. */
function write(name: string, value: unknown): { raw: number; gzip: number } {
  const text = JSON.stringify(value);
  writeFileSync(new URL(name, OUT_DIR), text);
  const raw = new TextEncoder().encode(text).length;
  const gzip = gzipSync(text, { level: SNAPSHOT_BUDGET.gzipLevel }).length;
  process.stdout.write(`  ${name}: ${kb(raw)} raw, ${kb(gzip)} gzip\n`);
  return { raw, gzip };
}

/** Throw when a file is over its budget. `folder` holds the budget, under packages/tarkov-data/src. */
function checkBudget(
  name: string,
  size: { raw: number; gzip: number },
  budget: { rawBytes: number; gzipBytes: number },
  folder: string,
): void {
  if (size.raw <= budget.rawBytes && size.gzip <= budget.gzipBytes) return;
  throw new Error(
    `${name} is ${kb(size.raw)} raw / ${kb(size.gzip)} gzip, over the budget of ` +
      `${kb(budget.rawBytes)} raw / ${kb(budget.gzipBytes)} gzip ` +
      `(packages/tarkov-data/src/${folder}/limits.ts)`,
  );
}

async function main(): Promise<void> {
  const source = chooseSource();
  const fetchImpl = source === "fixtures" ? fixtureFetch : createRetryingFetch();
  // Translations are required: without them every name would ship as its key.
  const clientOf = (mode: GameMode): TranslatingClient =>
    createTarkovClient(`${UPSTREAM}/${MODE_PATHS[mode]}/`, fetchImpl, undefined, {
      requireTranslations: true,
    });
  const client = clientOf("pvp");
  process.stdout.write(`game data: reading ${source} documents\n`);
  const documents = await fetchQuestDocuments(client);
  const mapDocuments = await fetchMapDocuments((mode) =>
    mode === "pvp" ? client : clientOf(mode),
  );
  const { snapshot, prices } = buildBuilderSnapshot(documents, source);
  const ammo = buildAmmoData(documents, source);
  const warnOf = (what: string) => (text: string) =>
    void process.stderr.write(`  warning: ${what}: ${text}\n`);
  const quests = buildQuestData(documents, source, warnOf("quests"));
  const hideout = buildHideoutData(documents, quests.quests, source, warnOf("hideout"));
  const maps = buildMapData(documents, mapDocuments, source, warnOf("maps"));
  mkdirSync(OUT_DIR, { recursive: true });
  const snapshotSize = write("builder-snapshot.json", packSnapshot(snapshot));
  write("builder-prices.json", prices);
  const ammoSize = write("ammo.json", ammo);
  const questSize = write("quests.json", packQuestData(quests));
  const hideoutSize = write("hideout.json", packHideoutData(hideout));
  const mapSize = write("maps.json", packMapData(maps));
  write("site.json", buildSiteData({ snapshot, ammo, quests, hideout, maps }, shortName));
  process.stdout.write(
    `  ${snapshot.weapons.length} weapons, ${snapshot.parts.length} parts, ` +
      `${ammo.rounds.length} rounds, ${quests.quests.length} quests, ` +
      `${hideout.stations.length} stations, ${hideout.crafts.length} crafts, ` +
      `${maps.maps.length} maps, data as of ${snapshot.dataAsOf}\n`,
  );
  checkBudget("builder-snapshot.json", snapshotSize, SNAPSHOT_BUDGET, "snapshot");
  checkBudget("ammo.json", ammoSize, AMMO_BUDGET, "ammo-data");
  checkBudget("quests.json", questSize, QUEST_BUDGET, "quest-data");
  checkBudget("hideout.json", hideoutSize, HIDEOUT_BUDGET, "hideout-data");
  checkBudget("maps.json", mapSize, MAP_BUDGET, "map-data");
}

try {
  await main();
} catch (error) {
  process.stderr.write(
    error instanceof SnapshotDriftError
      ? `${error.message}\n`
      : `game data failed: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
  );
  process.exit(1);
}
