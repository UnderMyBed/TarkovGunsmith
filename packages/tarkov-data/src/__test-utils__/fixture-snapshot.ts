import { buildAmmoData, fetchAmmoDocuments } from "../ammo-data/generate.js";
import type { AmmoData } from "../ammo-data/types.js";
import { fixtureClient } from "../__fixtures__/client.js";
import type { TarkovJsonClient } from "../client.js";
import type { Barter } from "../queries/barters.js";
import type { AttachablePart } from "../queries/parts.js";
import { createOfferResolver, type OfferResolver } from "../queries/shared/buy-for.js";
import type { WeaponTree } from "../queries/slot-graph.js";
import type { WeaponListItem } from "../queries/weaponList.js";
import { buildHideoutData } from "../hideout-data/generate.js";
import type { HideoutData } from "../hideout-data/types.js";
import { extractPrices, newestUpdated } from "../prices/table.js";
import type { LivePrices } from "../prices/fetch.js";
import { taskListItemSchema } from "../queries/tasks.js";
import { buildQuestData, fetchQuestDocuments } from "../quest-data/generate.js";
import type { QuestData } from "../quest-data/types.js";
import { buildBuilderSnapshot, fetchSnapshotDocuments } from "../snapshot/generate.js";
import { staticBuilderDataSource, type BuilderDataSource } from "../snapshot/source.js";
import type { BuilderPrices, BuilderSnapshot } from "../snapshot/types.js";
import { snapshotPartCatalog, snapshotWeaponList, snapshotWeaponTree } from "../snapshot/views.js";

/**
 * The Builder snapshot built from a client's documents — the committed captures by default —
 * through the real generator, exactly as `apps/web` builds it for e2e. Built fresh per call:
 * tests may not share a mutable object.
 */
export async function fixtureSnapshot(
  client: TarkovJsonClient = fixtureClient(),
): Promise<{ snapshot: BuilderSnapshot; prices: BuilderPrices }> {
  return buildBuilderSnapshot(await fetchSnapshotDocuments(client), "fixtures");
}

/** The ammo data built from a client's documents through the real generator. */
export async function fixtureAmmoData(
  client: TarkovJsonClient = fixtureClient(),
): Promise<AmmoData> {
  return buildAmmoData(await fetchAmmoDocuments(client), "fixtures");
}

/** The quest data built from a client's documents through the real generator. */
export async function fixtureQuestData(
  client: TarkovJsonClient = fixtureClient(),
): Promise<QuestData> {
  return buildQuestData(await fetchQuestDocuments(client), "fixtures");
}

/** The hideout data built from a client's documents through the real generator. */
export async function fixtureHideoutData(
  client: TarkovJsonClient = fixtureClient(),
): Promise<HideoutData> {
  const docs = await fetchQuestDocuments(client);
  return buildHideoutData(docs, buildQuestData(docs, "fixtures").quests, "fixtures");
}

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
 * ammo, quest and hideout data.
 */
export async function fixtureBuilderData(
  client: TarkovJsonClient = fixtureClient(),
): Promise<BuilderDataSource> {
  const { snapshot, prices } = await fixtureSnapshot(client);
  return staticBuilderDataSource(
    snapshot,
    prices,
    await fixtureAmmoData(client),
    await fixtureQuestData(client),
    await fixtureHideoutData(client),
    await fixtureHideoutPrices(),
  );
}

/** The part catalog the Builder sees, priced at the captures' prices. */
export async function fixturePartCatalog(
  client: TarkovJsonClient = fixtureClient(),
): Promise<AttachablePart[]> {
  const { snapshot, prices } = await fixtureSnapshot(client);
  return snapshotPartCatalog(snapshot, prices.prices);
}

/** The weapon list the Builder sees, priced at the captures' prices. */
export async function fixtureWeaponList(
  client: TarkovJsonClient = fixtureClient(),
): Promise<WeaponListItem[]> {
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
