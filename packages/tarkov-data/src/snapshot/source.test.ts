import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fixtureAmmoData,
  fixtureBuilderData,
  fixtureHideoutData,
  fixtureHideoutPrices,
  fixtureMapData,
  fixtureQuestData,
  fixtureSiteData,
  fixtureSnapshot,
} from "../__test-utils__/fixture-snapshot.js";
import itemsCapture from "../__fixtures__/items-sample.json" with { type: "json" };
import { packHideoutData } from "../hideout-data/packed.js";
import { packMapData } from "../map-data/packed.js";
import { packQuestData } from "../quest-data/packed.js";
import { SnapshotVersionError } from "./load.js";
import { packSnapshot } from "./packed.js";
import { PriceFetchError, type PriceReply, type PriceRequest } from "../prices/fetch.js";
import {
  createBuilderDataSource,
  memoryFetchedAtStore,
  requestPricesFromWorker,
  staticBuilderDataSource,
  type PriceWorker,
} from "./source.js";

const SNAPSHOT_URL = "/data/builder-snapshot.json";
const AMMO_URL = "/data/ammo.json";
const QUESTS_URL = "/data/quests.json";
const HIDEOUT_URL = "/data/hideout.json";
const MAPS_URL = "/data/maps.json";
const SITE_URL = "/data/site.json";
const ITEMS_URL = "https://json.tarkov.dev/regular/items";

const urlOf = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, statusText: status === 200 ? "OK" : "Nope" });

/** A fetch that answers the snapshot and the raw items document, counting each. */
async function fakeUpstream() {
  const { snapshot, prices } = await fixtureSnapshot();
  const calls: string[] = [];
  let snapshotStatus = 200;
  let itemsBody: unknown = itemsCapture.document;
  let itemsStatus = 200;
  const fetchImpl = vi.fn((input: RequestInfo | URL) => {
    const url = urlOf(input);
    calls.push(url);
    if (url === SNAPSHOT_URL) return Promise.resolve(json(packSnapshot(snapshot), snapshotStatus));
    return Promise.resolve(json(itemsBody, itemsStatus));
  }) as unknown as typeof fetch;
  return {
    snapshot,
    prices,
    calls,
    fetchImpl,
    failSnapshot: (status: number) => (snapshotStatus = status),
    setItems: (body: unknown, status = 200) => {
      itemsBody = body;
      itemsStatus = status;
    },
  };
}

// The captured document is current at its own `asOf`, so one price load is one request.
beforeEach(async () => {
  const { prices } = await fixtureSnapshot();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(prices.dataAsOf));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// Fetched now, which the fake clock holds at the capture's own `asOf`.
const live = (prices: { prices: unknown; dataAsOf: string }) => ({
  table: prices.prices,
  asOf: prices.dataAsOf,
  fetchedAt: Date.parse(prices.dataAsOf),
});

describe("createBuilderDataSource", () => {
  it("loads the snapshot once and prices from the raw items document", async () => {
    const up = await fakeUpstream();
    const source = createBuilderDataSource({
      snapshotUrl: SNAPSHOT_URL,
      ammoUrl: AMMO_URL,
      questsUrl: QUESTS_URL,
      hideoutUrl: HIDEOUT_URL,
      mapsUrl: MAPS_URL,
      siteUrl: SITE_URL,
      itemsUrl: ITEMS_URL,
      fetchImpl: up.fetchImpl,
    });
    expect(await source.snapshot()).toEqual(up.snapshot);
    expect(await source.snapshot()).toEqual(up.snapshot);
    // The items capture is the untranslated envelope, and no price field is translated, so
    // the live path prices exactly what the generator priced.
    expect(await source.prices()).toEqual(live(up.prices));
    await source.prices();
    expect(up.calls).toEqual([SNAPSHOT_URL, ITEMS_URL]);
  });

  it("refetches prices once their time is up", async () => {
    const up = await fakeUpstream();
    const source = createBuilderDataSource({
      snapshotUrl: SNAPSHOT_URL,
      ammoUrl: AMMO_URL,
      questsUrl: QUESTS_URL,
      hideoutUrl: HIDEOUT_URL,
      mapsUrl: MAPS_URL,
      siteUrl: SITE_URL,
      itemsUrl: ITEMS_URL,
      fetchImpl: up.fetchImpl,
      priceTtlMs: 0,
    });
    await source.prices();
    await source.prices();
    expect(up.calls.filter((u) => u === ITEMS_URL)).toHaveLength(2);
  });

  it("keeps the time of the last fetch, so the next load within the hour may use the cache", async () => {
    const up = await fakeUpstream();
    const caches: (RequestCache | undefined)[] = [];
    const fetchImpl = ((input: RequestInfo | URL, init?: RequestInit) => {
      if (urlOf(input) === ITEMS_URL) caches.push(init?.cache);
      return up.fetchImpl(input, init);
    }) as typeof fetch;
    const stored: number[] = [];
    const store = memoryFetchedAtStore();
    const source = createBuilderDataSource({
      snapshotUrl: SNAPSHOT_URL,
      ammoUrl: AMMO_URL,
      questsUrl: QUESTS_URL,
      hideoutUrl: HIDEOUT_URL,
      mapsUrl: MAPS_URL,
      siteUrl: SITE_URL,
      itemsUrl: ITEMS_URL,
      fetchImpl,
      priceTtlMs: 0,
      fetchedAtStore: {
        get: () => store.get(),
        set: (at) => {
          stored.push(at);
          store.set(at);
        },
      },
    });
    await source.prices();
    await source.prices();
    expect(caches).toEqual(["no-cache", "default"]);
    expect(stored).toEqual([Date.now(), Date.now()]);
  });

  it("records no fetch time for a copy the cache served after upstream failed", async () => {
    const up = await fakeUpstream();
    const fetchImpl = ((input: RequestInfo | URL, init?: RequestInit) =>
      urlOf(input) === ITEMS_URL && init?.cache === "no-cache"
        ? Promise.reject(new TypeError("Failed to fetch"))
        : up.fetchImpl(input, init)) as typeof fetch;
    const stored: number[] = [];
    const source = createBuilderDataSource({
      snapshotUrl: SNAPSHOT_URL,
      ammoUrl: AMMO_URL,
      questsUrl: QUESTS_URL,
      hideoutUrl: HIDEOUT_URL,
      mapsUrl: MAPS_URL,
      siteUrl: SITE_URL,
      itemsUrl: ITEMS_URL,
      fetchImpl,
      fetchedAtStore: { get: () => null, set: (at) => stored.push(at) },
    });
    expect(await source.prices()).toMatchObject({ asOf: up.prices.dataAsOf, fetchedAt: null });
    expect(stored).toEqual([]);
  });

  it("fails a snapshot load loudly and retries it next time", async () => {
    const up = await fakeUpstream();
    const source = createBuilderDataSource({
      snapshotUrl: SNAPSHOT_URL,
      ammoUrl: AMMO_URL,
      questsUrl: QUESTS_URL,
      hideoutUrl: HIDEOUT_URL,
      mapsUrl: MAPS_URL,
      siteUrl: SITE_URL,
      itemsUrl: ITEMS_URL,
      fetchImpl: up.fetchImpl,
    });
    up.failSnapshot(404);
    await expect(source.snapshot()).rejects.toThrow("Failed to load game data: 404 Nope");
    up.failSnapshot(200);
    expect(await source.snapshot()).toEqual(up.snapshot);
  });

  it("fails a price fetch loudly, and does not keep the failure", async () => {
    const up = await fakeUpstream();
    const source = createBuilderDataSource({
      snapshotUrl: SNAPSHOT_URL,
      ammoUrl: AMMO_URL,
      questsUrl: QUESTS_URL,
      hideoutUrl: HIDEOUT_URL,
      mapsUrl: MAPS_URL,
      siteUrl: SITE_URL,
      itemsUrl: ITEMS_URL,
      fetchImpl: up.fetchImpl,
    });
    up.setItems({}, 503);
    await expect(source.prices()).rejects.toBeInstanceOf(PriceFetchError);
    up.setItems({ data: {} });
    await expect(source.prices()).rejects.toThrow("The items document has no data.items map");
    up.setItems(null);
    await expect(source.prices()).rejects.toThrow("no data.items map");
    up.setItems(itemsCapture.document);
    expect(await source.prices()).toEqual(live(up.prices));
  });

  it("keeps a newer price load when an older one fails after it", async () => {
    const up = await fakeUpstream();
    let rejectFirst: (error: Error) => void = () => {};
    let first = true;
    const fetchImpl = ((input: RequestInfo | URL, init?: RequestInit) => {
      if (urlOf(input) === ITEMS_URL && first) {
        first = false;
        return new Promise<Response>((_, reject) => (rejectFirst = reject));
      }
      // Nor does the HTTP cache hold a copy for the failed load to fall back on.
      if (init?.cache === "force-cache") return Promise.reject(new TypeError("no cached copy"));
      return up.fetchImpl(input, init);
    }) as typeof fetch;
    const source = createBuilderDataSource({
      snapshotUrl: SNAPSHOT_URL,
      ammoUrl: AMMO_URL,
      questsUrl: QUESTS_URL,
      hideoutUrl: HIDEOUT_URL,
      mapsUrl: MAPS_URL,
      siteUrl: SITE_URL,
      itemsUrl: ITEMS_URL,
      fetchImpl,
      priceTtlMs: 0,
    });
    const older = source.prices();
    await source.snapshot();
    await vi.waitFor(() => expect(first).toBe(false));
    const newer = source.prices();
    rejectFirst(new Error("slow and failed"));
    await expect(older).rejects.toThrow("slow and failed");
    // `vi.waitFor` moves the clock on, so only the table and its age are compared.
    const { table, asOf } = live(up.prices);
    expect(await newer).toMatchObject({ table, asOf });
  });

  it("uses the global fetch when given none", async () => {
    const up = await fakeUpstream();
    vi.stubGlobal("fetch", up.fetchImpl);
    const source = createBuilderDataSource({
      snapshotUrl: SNAPSHOT_URL,
      ammoUrl: AMMO_URL,
      questsUrl: QUESTS_URL,
      hideoutUrl: HIDEOUT_URL,
      mapsUrl: MAPS_URL,
      siteUrl: SITE_URL,
      itemsUrl: ITEMS_URL,
    });
    expect(await source.snapshot()).toEqual(up.snapshot);
  });
});

describe("createBuilderDataSource ammo", () => {
  const sourceOver = (fetchImpl: typeof fetch) =>
    createBuilderDataSource({
      snapshotUrl: SNAPSHOT_URL,
      ammoUrl: AMMO_URL,
      questsUrl: QUESTS_URL,
      hideoutUrl: HIDEOUT_URL,
      mapsUrl: MAPS_URL,
      siteUrl: SITE_URL,
      itemsUrl: ITEMS_URL,
      fetchImpl,
    });

  it("loads the ammo data once, and nothing else with it", async () => {
    const data = await fixtureAmmoData();
    const calls: string[] = [];
    const source = sourceOver((input) => {
      calls.push(urlOf(input));
      return Promise.resolve(json(data));
    });
    expect(await source.ammo()).toEqual(data);
    expect(await source.ammo()).toEqual(data);
    expect(calls).toEqual([AMMO_URL]);
  });

  it("reports a failed load and a file of another version, and tries again", async () => {
    const data = await fixtureAmmoData();
    const replies = [json("", 503), json({ ...data, schema: 0 }), json(data)];
    const source = sourceOver(() => Promise.resolve(replies.shift()!));
    await expect(source.ammo()).rejects.toThrow("Failed to load game data: 503 Nope");
    await expect(source.ammo()).rejects.toThrow(SnapshotVersionError);
    expect(await source.ammo()).toEqual(data);
  });
});

describe("createBuilderDataSource quests", () => {
  it("loads the quest data once, unpacked, and tries again after a failure", async () => {
    const data = await fixtureQuestData();
    const calls: string[] = [];
    const replies = [json("", 503), json(packQuestData(data))];
    const source = createBuilderDataSource({
      snapshotUrl: SNAPSHOT_URL,
      ammoUrl: AMMO_URL,
      questsUrl: QUESTS_URL,
      hideoutUrl: HIDEOUT_URL,
      mapsUrl: MAPS_URL,
      siteUrl: SITE_URL,
      itemsUrl: ITEMS_URL,
      fetchImpl: (input) => {
        calls.push(urlOf(input));
        return Promise.resolve(replies.shift()!);
      },
    });
    await expect(source.quests()).rejects.toThrow("Failed to load game data: 503 Nope");
    expect(await source.quests()).toEqual(data);
    expect(await source.quests()).toEqual(data);
    expect(calls).toEqual([QUESTS_URL, QUESTS_URL]);
  });
});

describe("createBuilderDataSource hideout", () => {
  async function hideoutSource(options: { priceTtlMs?: number; worker?: PriceWorker } = {}) {
    const data = await fixtureHideoutData();
    const up = await fakeUpstream();
    const calls: string[] = [];
    const caches: (RequestCache | undefined)[] = [];
    let fails = false;
    const source = createBuilderDataSource({
      snapshotUrl: SNAPSHOT_URL,
      ammoUrl: AMMO_URL,
      questsUrl: QUESTS_URL,
      hideoutUrl: HIDEOUT_URL,
      mapsUrl: MAPS_URL,
      siteUrl: SITE_URL,
      itemsUrl: ITEMS_URL,
      ...(options.priceTtlMs === undefined ? {} : { priceTtlMs: options.priceTtlMs }),
      ...(options.worker === undefined ? {} : { createPriceWorker: () => options.worker! }),
      fetchImpl: (input, init) => {
        calls.push(urlOf(input));
        if (urlOf(input) === ITEMS_URL) caches.push(init?.cache);
        if (fails) return Promise.resolve(json("", 503));
        return urlOf(input) === HIDEOUT_URL
          ? Promise.resolve(json(packHideoutData(data)))
          : up.fetchImpl(input, init);
      },
    });
    return { data, source, calls, caches, failAll: (on: boolean) => (fails = on) };
  }

  it("loads the hideout data once, unpacked, and tries again after a failure", async () => {
    const { data, source, calls, failAll } = await hideoutSource();
    failAll(true);
    await expect(source.hideout()).rejects.toThrow("Failed to load game data: 503 Nope");
    failAll(false);
    expect(await source.hideout()).toEqual(data);
    expect(await source.hideout()).toEqual(data);
    expect(calls).toEqual([HIDEOUT_URL, HIDEOUT_URL]);
  });

  it("prices every item of it, without the Builder's snapshot", async () => {
    const { data, source, calls } = await hideoutSource();
    const live = await source.hideoutPrices();
    expect(live).toEqual(await fixtureHideoutPrices());
    expect(Object.keys(live.table.items).sort()).toEqual(Object.keys(data.items).sort());
    await source.hideoutPrices();
    expect(calls).toEqual([HIDEOUT_URL, ITEMS_URL]);
  });

  it("shares the time of the last fetch with the Builder's prices, and nothing else", async () => {
    const { source, caches } = await hideoutSource();
    const builder = await source.prices();
    const hideout = await source.hideoutPrices();
    expect(caches).toEqual(["no-cache", "default"]);
    expect(hideout.table).not.toEqual(builder.table);
  });

  it("fetches again once the time is up, and does not keep a failure", async () => {
    const { source, caches, failAll } = await hideoutSource({ priceTtlMs: 0 });
    await source.hideoutPrices();
    failAll(true);
    await expect(source.hideoutPrices()).rejects.toBeInstanceOf(PriceFetchError);
    failAll(false);
    await source.hideoutPrices();
    expect(caches).toHaveLength(3);
  });

  it("asks the price worker for them", async () => {
    const w = fakeWorker();
    const { data, source, calls } = await hideoutSource({ worker: w.worker });
    const pending = source.hideoutPrices();
    await vi.waitFor(() => expect(w.sent).toHaveLength(1));
    expect(w.sent[0]!.ids).toEqual(Object.keys(data.items).sort());
    const prices = await fixtureHideoutPrices();
    w.reply({ ok: true, prices });
    expect(await pending).toEqual(prices);
    expect(calls).toEqual([HIDEOUT_URL]);
  });
});

describe("staticBuilderDataSource", () => {
  it("does the same with map data, which the SPA's source loads once", async () => {
    const data = await fixtureMapData();
    const { snapshot, prices } = await fixtureSnapshot();
    const none = staticBuilderDataSource(snapshot, prices);
    await expect(none.maps()).rejects.toThrow("This data source was given no map data");
    expect(await (await fixtureBuilderData()).maps()).toEqual(data);
    const fetchImpl = vi.fn(() => Promise.resolve(json(packMapData(data))));
    const source = createBuilderDataSource({
      snapshotUrl: SNAPSHOT_URL,
      ammoUrl: AMMO_URL,
      questsUrl: QUESTS_URL,
      hideoutUrl: HIDEOUT_URL,
      mapsUrl: MAPS_URL,
      siteUrl: SITE_URL,
      itemsUrl: ITEMS_URL,
      fetchImpl,
    });
    expect(await source.maps()).toEqual(data);
    await source.maps();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith(MAPS_URL, expect.anything());
  });

  it("does the same with site data, which the SPA's source loads once", async () => {
    const data = await fixtureSiteData();
    const { snapshot, prices } = await fixtureSnapshot();
    const none = staticBuilderDataSource(snapshot, prices);
    await expect(none.site()).rejects.toThrow("This data source was given no site data");
    expect(await (await fixtureBuilderData()).site()).toEqual(data);
    const fetchImpl = vi.fn(() => Promise.resolve(json(data)));
    const source = createBuilderDataSource({
      snapshotUrl: SNAPSHOT_URL,
      ammoUrl: AMMO_URL,
      questsUrl: QUESTS_URL,
      hideoutUrl: HIDEOUT_URL,
      mapsUrl: MAPS_URL,
      siteUrl: SITE_URL,
      itemsUrl: ITEMS_URL,
      fetchImpl,
    });
    expect(await source.site()).toEqual(data);
    await source.site();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith(SITE_URL, expect.anything());
  });

  it("does the same with hideout data and its prices", async () => {
    const { snapshot, prices } = await fixtureSnapshot();
    const [data, costs] = [await fixtureHideoutData(), await fixtureHideoutPrices()];
    const given = staticBuilderDataSource(snapshot, prices, undefined, undefined, data, costs);
    expect(await given.hideout()).toBe(data);
    expect(await given.hideoutPrices()).toBe(costs);
    const none = staticBuilderDataSource(snapshot, prices);
    await expect(none.hideout()).rejects.toThrow("This data source was given no hideout data");
    await expect(none.hideoutPrices()).rejects.toThrow(
      "This data source was given no hideout prices",
    );
  });

  it("hands back the ammo data it was given, and refuses when it was given none", async () => {
    const { snapshot, prices } = await fixtureSnapshot();
    const data = await fixtureAmmoData();
    expect(await staticBuilderDataSource(snapshot, prices, data).ammo()).toBe(data);
    await expect(staticBuilderDataSource(snapshot, prices).ammo()).rejects.toThrow(
      "This data source was given no ammo data",
    );
  });

  it("does the same with quest data", async () => {
    const { snapshot, prices } = await fixtureSnapshot();
    const data = await fixtureQuestData();
    const given = staticBuilderDataSource(snapshot, prices, undefined, data);
    expect(await given.quests()).toBe(data);
    await expect(staticBuilderDataSource(snapshot, prices).quests()).rejects.toThrow(
      "This data source was given no quest data",
    );
  });

  it("hands back what it was given", async () => {
    const { snapshot, prices } = await fixtureSnapshot();
    const source = staticBuilderDataSource(snapshot, prices);
    expect(await source.snapshot()).toBe(snapshot);
    expect(await source.prices()).toEqual({
      table: prices.prices,
      asOf: prices.dataAsOf,
      fetchedAt: Date.parse(prices.dataAsOf),
    });
  });
});

/** A stand-in Worker: records what it was sent and lets the test answer. */
function fakeWorker() {
  const sent: PriceRequest[] = [];
  let terminated = 0;
  const worker = {
    onmessage: null,
    onerror: null,
    onmessageerror: null,
    postMessage: (request: PriceRequest) => sent.push(request),
    terminate: () => void terminated++,
  } as unknown as PriceWorker;
  return {
    worker,
    sent,
    terminated: () => terminated,
    reply: (data: PriceReply) => {
      worker.onmessage?.call(worker as Worker, { data } as MessageEvent<PriceReply>);
    },
    fail: (message: string) => {
      worker.onerror?.call(worker as Worker, { message } as ErrorEvent);
    },
    garble: () => {
      worker.onmessageerror?.call(worker as Worker, {} as MessageEvent);
    },
  };
}

describe("requestPricesFromWorker", () => {
  const request: PriceRequest = { itemsUrl: ITEMS_URL, ids: ["a"], lastFetchedAt: null };
  const prices = {
    table: { items: { a: [1, 2, 3] as const }, trader: {} },
    asOf: "2026-10-17T00:00:00.000Z",
    fetchedAt: Date.parse("2026-10-17T00:05:00.000Z"),
  };

  it("posts the request, resolves the reply, and terminates the worker", async () => {
    const w = fakeWorker();
    const pending = requestPricesFromWorker(() => w.worker, request);
    expect(w.sent).toEqual([request]);
    w.reply({ ok: true, prices });
    expect(await pending).toEqual(prices);
    expect(w.terminated()).toBe(1);
  });

  it("rejects with the worker's own message when it could not read prices", async () => {
    const w = fakeWorker();
    const pending = requestPricesFromWorker(() => w.worker, request);
    w.reply({ ok: false, message: "json.tarkov.dev answered 503 Service Unavailable" });
    await expect(pending).rejects.toThrow(
      new PriceFetchError("json.tarkov.dev answered 503 Service Unavailable"),
    );
    expect(w.terminated()).toBe(1);
  });

  it("rejects when the worker fails, rather than fetching on the main thread", async () => {
    const w = fakeWorker();
    const pending = requestPricesFromWorker(() => w.worker, request);
    w.fail("SyntaxError: bad bundle");
    await expect(pending).rejects.toThrow("The price worker failed: SyntaxError: bad bundle");
    const silent = fakeWorker();
    const again = requestPricesFromWorker(() => silent.worker, request);
    silent.fail("");
    await expect(again).rejects.toThrow("The price worker failed: it did not start");
    expect(w.terminated() + silent.terminated()).toBe(2);
  });

  it("rejects a reply it cannot read", async () => {
    const w = fakeWorker();
    const pending = requestPricesFromWorker(() => w.worker, request);
    w.garble();
    await expect(pending).rejects.toThrow("The price worker's reply could not be read");
    expect(w.terminated()).toBe(1);
  });

  it("is what the data source uses when given a worker, with the snapshot's price ids", async () => {
    const up = await fakeUpstream();
    const w = fakeWorker();
    const source = createBuilderDataSource({
      snapshotUrl: SNAPSHOT_URL,
      ammoUrl: AMMO_URL,
      questsUrl: QUESTS_URL,
      hideoutUrl: HIDEOUT_URL,
      mapsUrl: MAPS_URL,
      siteUrl: SITE_URL,
      itemsUrl: ITEMS_URL,
      fetchImpl: up.fetchImpl,
      createPriceWorker: () => w.worker,
    });
    const pending = source.prices();
    await vi.waitFor(() => expect(w.sent).toHaveLength(1));
    expect(w.sent[0]?.itemsUrl).toBe(ITEMS_URL);
    expect(w.sent[0]?.ids.length).toBeGreaterThan(0);
    w.reply({ ok: true, prices });
    expect(await pending).toEqual(prices);
    // The main thread never asked upstream itself.
    expect(up.calls).toEqual([SNAPSHOT_URL]);
  });
});
