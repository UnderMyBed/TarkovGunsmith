import {
  buildAmmoData,
  buildBuilderSnapshot,
  buildHideoutData,
  buildMapData,
  buildQuestData,
  buildSiteData,
  createTarkovClient,
  fetchAmmoDocuments,
  fetchMapDocuments,
  fetchQuestDocuments,
  fetchSnapshotDocuments,
  MODE_PATHS,
  type AmmoData,
  type BuilderPrices,
  type BuilderSnapshot,
  type GameMode,
  type HideoutData,
  type MapData,
  type QuestData,
  type SiteData,
} from "@tarkov/data";
import { upstreamFixtureBody } from "../../e2e/upstream-fixtures.js";
import { shortName } from "../features/quests/book.js";

/** A client that answers from the committed captures (`packages/tarkov-data/src/__fixtures__/`). */
function capturedClient(mode: GameMode = "pvp") {
  return createTarkovClient(`https://json.tarkov.dev/${MODE_PATHS[mode]}/`, (input) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const body = upstreamFixtureBody(new URL(url).pathname);
    return Promise.resolve(new Response(body, { status: body === null ? 404 : 200 }));
  });
}

/**
 * The snapshot and prices the fixture deploy serves, generated from the captures exactly as
 * `scripts/builder-snapshot.ts` does: real weapons with real presets, for tests whose point needs
 * them.
 */
export async function capturedBuilderData(): Promise<{
  snapshot: BuilderSnapshot;
  prices: BuilderPrices;
}> {
  return buildBuilderSnapshot(await fetchSnapshotDocuments(capturedClient()), "fixtures");
}

/** The ammo data the fixture deploy serves, generated the same way. */
export async function capturedAmmoData(): Promise<AmmoData> {
  return buildAmmoData(await fetchAmmoDocuments(capturedClient()), "fixtures");
}

/** The quest data the fixture deploy serves, generated the same way. */
export async function capturedQuestData(): Promise<QuestData> {
  return buildQuestData(await fetchQuestDocuments(capturedClient()), "fixtures");
}

/** The hideout data the fixture deploy serves, generated the same way. */
export async function capturedHideoutData(): Promise<HideoutData> {
  const docs = await fetchQuestDocuments(capturedClient());
  return buildHideoutData(docs, buildQuestData(docs, "fixtures").quests, "fixtures");
}

/** The map data the fixture deploy serves, generated the same way. */
export async function capturedMapData(): Promise<MapData> {
  return buildMapData(
    await fetchQuestDocuments(capturedClient()),
    await fetchMapDocuments(capturedClient),
    "fixtures",
  );
}

/** The site's numbers the fixture deploy serves, counted from the same files. */
export async function capturedSiteData(): Promise<SiteData> {
  const files = {
    snapshot: (await capturedBuilderData()).snapshot,
    ammo: await capturedAmmoData(),
    quests: await capturedQuestData(),
    hideout: await capturedHideoutData(),
    maps: await capturedMapData(),
  };
  return buildSiteData(files, shortName);
}
