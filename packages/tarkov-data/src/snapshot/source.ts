import {
  fetchPriceTable,
  PriceFetchError,
  type LivePrices,
  type PriceReply,
  type PriceRequest,
} from "../prices/fetch.js";
import { parseAmmoData } from "../ammo-data/load.js";
import type { AmmoData } from "../ammo-data/types.js";
import { parseHideoutData } from "../hideout-data/load.js";
import type { HideoutData } from "../hideout-data/types.js";
import { parseMapData } from "../map-data/load.js";
import type { MapData } from "../map-data/types.js";
import { parseQuestData } from "../quest-data/load.js";
import type { QuestData } from "../quest-data/types.js";
import { parseSiteData } from "../site-data/load.js";
import type { SiteData } from "../site-data/types.js";
import { parseBuilderSnapshot } from "./load.js";
import type { BuilderPrices, BuilderSnapshot } from "./types.js";
import { snapshotPriceIds } from "./views.js";

/** Where the game data hooks get game data and prices from. */
export interface BuilderDataSource {
  /** The build-time snapshot. Loaded once per page. */
  snapshot(): Promise<BuilderSnapshot>;
  /** Live prices for every id the snapshot's offers depend on, and their age. */
  prices(): Promise<LivePrices>;
  /** The Ammo page's data. Loaded once per page, when first asked for. */
  ammo(): Promise<AmmoData>;
  /** The Quests page's data. Loaded once per page, when first asked for. */
  quests(): Promise<QuestData>;
  /** The Hideout page's data. Loaded once per page, when first asked for. */
  hideout(): Promise<HideoutData>;
  /** Live prices for every item of the hideout data, and their age. */
  hideoutPrices(): Promise<LivePrices>;
  /** The Maps page's data. Loaded once per page, when first asked for. */
  maps(): Promise<MapData>;
  /** How much the site holds, and its maps. Loaded once per page, when first asked for. */
  site(): Promise<SiteData>;
}

/** The part of a `Worker` the price transport uses; a real `Worker` is one. */
export type PriceWorker = Pick<
  Worker,
  "postMessage" | "terminate" | "onmessage" | "onerror" | "onmessageerror"
>;

/** Keeps one timestamp (ms). Reading or writing may fail, as storage may be unavailable. */
export interface FetchedAtStore {
  get(): number | null;
  set(fetchedAt: number): void;
}

/** A {@link FetchedAtStore} that lasts as long as the page. */
export function memoryFetchedAtStore(): FetchedAtStore {
  let value: number | null = null;
  return {
    get: () => value,
    set: (fetchedAt) => {
      value = fetchedAt;
    },
  };
}

export interface BuilderDataSourceOptions {
  /** Where the snapshot is served, e.g. `/data/builder-snapshot.json`. */
  readonly snapshotUrl: string;
  /** Where the ammo data is served, e.g. `/data/ammo.json`. */
  readonly ammoUrl: string;
  /** Where the quest data is served, e.g. `/data/quests.json`. */
  readonly questsUrl: string;
  /** Where the hideout data is served, e.g. `/data/hideout.json`. */
  readonly hideoutUrl: string;
  /** Where the map data is served, e.g. `/data/maps.json`. */
  readonly mapsUrl: string;
  /** Where the site's numbers are served, e.g. `/data/site.json`. */
  readonly siteUrl: string;
  /** The raw upstream items document prices are read from. */
  readonly itemsUrl: string;
  readonly fetchImpl?: typeof fetch;
  /** How long a price table is reused before it is fetched again. */
  readonly priceTtlMs?: number;
  /**
   * Where the time of the last fetch from upstream (`LivePrices.fetchedAt`) is kept between
   * page loads, so a fresh page knows whether the HTTP cache's copy is recent. Kept in memory
   * when left out.
   */
  readonly fetchedAtStore?: FetchedAtStore;
  /**
   * Starts the price Web Worker (`apps/web/src/prices.worker.ts`). Left out where `Worker`
   * does not exist — tests, Node — and the prices are then fetched on the calling thread.
   */
  readonly createPriceWorker?: () => PriceWorker;
}

/**
 * Ask a fresh price worker for one table, then terminate it: the parsed items document lives
 * only in the worker, and terminating it frees it at once.
 *
 * A worker that fails to start, or whose reply cannot be read, rejects rather than falling
 * back to the main thread: a broken worker bundle must show, not hide behind a slower page.
 */
export function requestPricesFromWorker(
  createWorker: () => PriceWorker,
  request: PriceRequest,
): Promise<LivePrices> {
  return new Promise((resolve, reject) => {
    const worker = createWorker();
    worker.onmessage = (event: MessageEvent<PriceReply>) => {
      worker.terminate();
      const reply = event.data;
      if (reply.ok) resolve(reply.prices);
      else reject(new PriceFetchError(reply.message));
    };
    worker.onerror = (event: ErrorEvent) => {
      worker.terminate();
      reject(
        new PriceFetchError(`The price worker failed: ${event.message || "it did not start"}`),
      );
    };
    worker.onmessageerror = () => {
      worker.terminate();
      reject(new PriceFetchError("The price worker's reply could not be read"));
    };
    worker.postMessage(request);
  });
}

/** Load a generated file once. A rejection is not kept, so a failed load can be tried again. */
function loadOnce<T>(
  url: string,
  doFetch: typeof fetch,
  parse: (json: unknown) => T,
): () => Promise<T> {
  let loaded: Promise<T> | undefined;
  return () => {
    if (loaded !== undefined) return loaded;
    const promise = (async () => {
      const response = await doFetch(url, { headers: { Accept: "application/json" } });
      if (!response.ok) {
        throw new Error(`Failed to load game data: ${response.status} ${response.statusText}`);
      }
      return parse(await response.json());
    })();
    promise.catch(() => {
      loaded = undefined;
    });
    loaded = promise;
    return promise;
  };
}

/**
 * The SPA's data source.
 *
 * Everything but the live prices comes from the site itself. Those come from upstream's `items` document, fetched without its `_en` translations — no price field is
 * translated — and reduced to a price table for the ids of the snapshot, or of the hideout data:
 * in a Web Worker when one is given, so the 17 MB parse never runs on the main thread.
 *
 * A rejection is never cached, so a failed load retries on the next request instead of
 * sticking for the life of the page.
 */
export function createBuilderDataSource(options: BuilderDataSourceOptions): BuilderDataSource {
  const {
    snapshotUrl,
    ammoUrl,
    questsUrl,
    hideoutUrl,
    mapsUrl,
    siteUrl,
    itemsUrl,
    fetchImpl,
    priceTtlMs = 3_600_000,
    createPriceWorker,
    fetchedAtStore = memoryFetchedAtStore(),
  } = options;
  const doFetch: typeof fetch = (input, init) =>
    fetchImpl !== undefined ? fetchImpl(input, init) : fetch(input, init);

  const snapshot = loadOnce(snapshotUrl, doFetch, parseBuilderSnapshot);
  const ammo = loadOnce(ammoUrl, doFetch, parseAmmoData);
  const quests = loadOnce(questsUrl, doFetch, parseQuestData);
  const hideout = loadOnce(hideoutUrl, doFetch, parseHideoutData);
  const maps = loadOnce(mapsUrl, doFetch, parseMapData);
  const site = loadOnce(siteUrl, doFetch, parseSiteData);

  /** One price table, for the ids it is asked about, reused until its time is up. */
  const pricesFor = (idsOf: () => Promise<readonly string[]>): (() => Promise<LivePrices>) => {
    let priceEntry: { at: number; promise: Promise<LivePrices> } | undefined;
    return () => {
      const now = Date.now();
      if (priceEntry !== undefined && now - priceEntry.at < priceTtlMs) return priceEntry.promise;
      const promise = (async () => {
        const request: PriceRequest = {
          itemsUrl,
          ids: await idsOf(),
          lastFetchedAt: fetchedAtStore.get(),
        };
        const live =
          createPriceWorker !== undefined
            ? await requestPricesFromWorker(createPriceWorker, request)
            : await fetchPriceTable(request, { fetchImpl: doFetch });
        // A copy the cache served after upstream failed has no known fetch time to keep.
        if (live.fetchedAt === null) return live;
        fetchedAtStore.set(live.fetchedAt);
        return live;
      })();
      const entry = { at: now, promise };
      promise.catch(() => {
        if (priceEntry === entry) priceEntry = undefined;
      });
      priceEntry = entry;
      return promise;
    };
  };
  const prices = pricesFor(async () => snapshotPriceIds(await snapshot()));
  const hideoutPrices = pricesFor(async () => Object.keys((await hideout()).items).sort());

  return { snapshot, prices, ammo, quests, hideout, hideoutPrices, maps, site };
}

/** A data source over values already in hand, for tests. Asking for one it was not given fails. */
export function staticBuilderDataSource(
  snapshot: BuilderSnapshot,
  prices: BuilderPrices,
  ammo?: AmmoData,
  quests?: QuestData,
  hideout?: HideoutData,
  hideoutPrices?: LivePrices,
  maps?: MapData,
  site?: SiteData,
): BuilderDataSource {
  const live: LivePrices = {
    table: prices.prices,
    asOf: prices.dataAsOf,
    fetchedAt: Date.parse(prices.dataAsOf),
  };
  const given =
    <T>(value: T | undefined, what: string) =>
    (): Promise<T> =>
      value === undefined
        ? Promise.reject(new Error(`This data source was given no ${what}`))
        : Promise.resolve(value);
  return {
    snapshot: () => Promise.resolve(snapshot),
    prices: () => Promise.resolve(live),
    ammo: given(ammo, "ammo data"),
    quests: given(quests, "quest data"),
    hideout: given(hideout, "hideout data"),
    hideoutPrices: given(hideoutPrices, "hideout prices"),
    maps: given(maps, "map data"),
    site: given(site, "site data"),
  };
}
