import { buildAmmoData, fetchAmmoDocuments } from "../ammo-data/generate.js";
import type { AmmoData } from "../ammo-data/types.js";
import { fixtureClient, MAP_FIXTURES } from "../__fixtures__/client.js";
import type { TarkovJsonClient } from "../client.js";
import type { Barter } from "../queries/barters.js";
import type { AttachablePart } from "../queries/parts.js";
import { createOfferResolver, type OfferResolver } from "../queries/shared/buy-for.js";
import type { WeaponTree } from "../queries/slot-graph.js";
import type { WeaponListItem } from "../queries/weaponList.js";
import { buildHideoutData } from "../hideout-data/generate.js";
import type { HideoutData } from "../hideout-data/types.js";
import { buildMapData } from "../map-data/generate.js";
import { fetchMapDocuments } from "../map-data/read.js";
import type { MapData } from "../map-data/types.js";
import { extractPrices, newestUpdated } from "../prices/table.js";
import type { LivePrices } from "../prices/fetch.js";
import { taskListItemSchema } from "../queries/tasks.js";
import { buildQuestData, fetchQuestDocuments } from "../quest-data/generate.js";
import type { QuestData } from "../quest-data/types.js";
import { buildSiteData } from "../site-data/generate.js";
import type { SiteData } from "../site-data/types.js";
import { buildBuilderSnapshot, fetchSnapshotDocuments } from "../snapshot/generate.js";
import { staticBuilderDataSource, type BuilderDataSource } from "../snapshot/source.js";
import type { BuilderPrices, BuilderSnapshot } from "../snapshot/types.js";
import { snapshotPartCatalog, snapshotWeaponList, snapshotWeaponTree } from "../snapshot/views.js";

/**
 * What `build` makes of a client's documents. Of the committed captures, the default, it is built
 * once per test file and copied for each call: tests may not share a mutable object.
 */
function fromFixtures<T>(build: (client: TarkovJsonClient) => Promise<T>) {
  let captured: Promise<T> | undefined;
  return async (client?: TarkovJsonClient): Promise<T> =>
    client ? build(client) : structuredClone(await (captured ??= build(fixtureClient())));
}

/**
 * The Builder snapshot built from a client's documents through the real generator, exactly as
 * `apps/web` builds it for e2e.
 */
export const fixtureSnapshot = fromFixtures(
  async (client): Promise<{ snapshot: BuilderSnapshot; prices: BuilderPrices }> =>
    buildBuilderSnapshot(await fetchSnapshotDocuments(client), "fixtures"),
);

/** The ammo data built from a client's documents through the real generator. */
export const fixtureAmmoData = fromFixtures(async (client): Promise<AmmoData> =>
  buildAmmoData(await fetchAmmoDocuments(client), "fixtures"),
);

/** The quest data built from a client's documents through the real generator. */
export const fixtureQuestData = fromFixtures(async (client): Promise<QuestData> =>
  buildQuestData(await fetchQuestDocuments(client), "fixtures"),
);

/** The hideout data built from a client's documents through the real generator. */
export const fixtureHideoutData = fromFixtures(async (client): Promise<HideoutData> => {
  const docs = await fetchQuestDocuments(client);
  return buildHideoutData(docs, buildQuestData(docs, "fixtures").quests, "fixtures");
});

/** The map data built from the captures of every mode through the real generator. */
export const fixtureMapData = fromFixtures(async (client): Promise<MapData> =>
  buildMapData(
    await fetchQuestDocuments(client),
    await fetchMapDocuments((mode) => fixtureClient({ maps: MAP_FIXTURES[mode] })),
    "fixtures",
  ),
);

/** The site data counted from the captures' other files. */
export const fixtureSiteData = fromFixtures(async (): Promise<SiteData> => {
  const files = {
    snapshot: (await fixtureSnapshot()).snapshot,
    ammo: await fixtureAmmoData(),
    quests: await fixtureQuestData(),
    hideout: await fixtureHideoutData(),
    maps: await fixtureMapData(),
  };
  return buildSiteData(files, (_, name) => name);
});

/** What the captures say every item of the hideout data costs. */
export async function fixtureHideoutPrices(): Promise<LivePrices> {
  const { items } = (await fetchSnapshotDocuments(fixtureClient())).items;
  const ids = Object.keys((await fixtureHideoutData()).items);
  const asOf = newestUpdated(items)!;
  return {
    table: extractPrices((id) => items[id], ids).table,
    asOf,
    fetchedAt: Date.parse(asOf),
  };
}

/**
 * A Builder data source over {@link fixtureSnapshot}, priced at the captures' prices, with their
 * ammo, quest, hideout, map and site data.
 */
export async function fixtureBuilderData(client?: TarkovJsonClient): Promise<BuilderDataSource> {
  const { snapshot, prices } = await fixtureSnapshot(client);
  return staticBuilderDataSource(
    snapshot,
    prices,
    await fixtureAmmoData(client),
    await fixtureQuestData(client),
    await fixtureHideoutData(client),
    await fixtureHideoutPrices(),
    await fixtureMapData(),
    await fixtureSiteData(),
  );
}

/** The part catalog the Builder sees, priced at the captures' prices. */
export async function fixturePartCatalog(client?: TarkovJsonClient): Promise<AttachablePart[]> {
  const { snapshot, prices } = await fixtureSnapshot(client);
  return snapshotPartCatalog(snapshot, prices.prices);
}

/** The weapon list the Builder sees, priced at the captures' prices. */
export async function fixtureWeaponList(client?: TarkovJsonClient): Promise<WeaponListItem[]> {
  const { snapshot, prices } = await fixtureSnapshot(client);
  return snapshotWeaponList(snapshot, prices.prices);
}

/** One weapon's tree as the Builder sees it. */
export async function fixtureWeaponTree(
  client: TarkovJsonClient,
  weaponId: string,
): Promise<WeaponTree> {
  return snapshotWeaponTree((await fixtureSnapshot(client)).snapshot, weaponId);
}

/**
 * `createOfferResolver` over a client's documents, with traders validated by the generator
 * first — what pricing an item straight from the documents looks like. Tasks are every task
 * in the documents, not the snapshot's: the snapshot keeps only the quests that gate one of
 * its own offers, and the resolver may be asked about any item.
 */
export async function fixtureOfferResolver(
  client: TarkovJsonClient = fixtureClient(),
): Promise<OfferResolver> {
  const docs = await fetchSnapshotDocuments(client);
  const { snapshot } = buildBuilderSnapshot(docs, "fixtures");
  const traderName = new Map(snapshot.traders.map((t) => [t.id, t.normalizedName]));
  const tasks = Object.values(docs.tasks.tasks).map((raw) =>
    taskListItemSchema.parse({
      ...(raw as object),
      trader: { normalizedName: traderName.get((raw as { trader: string }).trader) },
    }),
  );
  return createOfferResolver({
    items: docs.items.items,
    traders: snapshot.traders,
    tasks,
    // Unvalidated: the generator parses only barters that reward a snapshot item, so one for
    // anything else reaches the resolver as upstream sent it. The captured barters are all
    // well-formed; a test that breaks one should build its resolver itself.
    barters: docs.barters as Barter[],
  });
}
