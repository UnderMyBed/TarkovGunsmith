import { readFileSync } from "node:fs";
import {
  parseAmmoData,
  parseHideoutData,
  parseMapData,
  parseQuestData,
  parseSiteData,
} from "@tarkov/data";
import { test, expect } from "./upstream.js";
import { fixtureItemCount, fixtureQuestCount, fixtureStationCount } from "./upstream-fixtures.js";
import { openShared, problems, sharedNames, startBuild } from "./builder-helpers.js";

/**
 * The Builder runs on the build-time snapshot (#211): its weapons, parts and slots come from
 * `/data/builder-snapshot.json`, and the only upstream request it makes is the raw `items`
 * document it prices from.
 */

/** The snapshot this run's build generated — the same file `wrangler pages dev` serves. */
const SNAPSHOT = JSON.parse(
  readFileSync(new URL("../dist/data/builder-snapshot.json", import.meta.url), "utf8"),
) as { dataAsOf: string; source: string };

const BOGUS_PART = "000000000000000000000000";

test.describe("Builder snapshot", () => {
  test("is the fixture snapshot outside the release deploy", () => {
    expect(SNAPSHOT.source).toBe("fixtures");
  });

  test("is served with the ammo data, built from the same captures", async ({ request }) => {
    const response = await request.get("/data/ammo.json");
    expect(response.status()).toBe(200);
    const ammo = parseAmmoData(await response.json());
    expect(ammo).toMatchObject({ source: "fixtures", dataAsOf: SNAPSHOT.dataAsOf });
    // Every captured round but the one signal flare.
    expect(ammo.rounds).toHaveLength(fixtureItemCount("ItemPropertiesAmmo") - 1);
  });

  test("is served with the quest data, built from the same captures", async ({ request }) => {
    const response = await request.get("/data/quests.json");
    expect(response.status()).toBe(200);
    const data = parseQuestData(await response.json());
    expect(data).toMatchObject({ source: "fixtures", dataAsOf: SNAPSHOT.dataAsOf });
    expect(data.quests).toHaveLength(fixtureQuestCount());
    const named = data.quests.find((quest) => quest.slug === "the-extortionist")!;
    expect(named.name).toBe("The Extortionist");
    expect(named.steps[0]!.keys.flat().map((id) => data.items[id]!.name)).toEqual(["Unknown key"]);
  });

  test("is served with the hideout data, built from the same captures", async ({ request }) => {
    const response = await request.get("/data/hideout.json");
    expect(response.status()).toBe(200);
    const data = parseHideoutData(await response.json());
    expect(data).toMatchObject({ source: "fixtures", dataAsOf: SNAPSHOT.dataAsOf });
    expect(data.stations).toHaveLength(fixtureStationCount());
    const stash = data.stations.find((station) => station.slug === "stash")!;
    expect(stash.levels[0]!.gives).toContain("300 stash slots");
  });

  test("is served with the map data, built from the same captures", async ({ request }) => {
    const response = await request.get("/data/maps.json");
    expect(response.status()).toBe(200);
    const data = parseMapData(await response.json());
    expect(data).toMatchObject({ source: "fixtures", dataAsOf: SNAPSHOT.dataAsOf });
    expect(data.maps).toHaveLength(14);
    const customs = data.maps.find((map) => map.slug === "customs")!;
    expect(customs.modes.pvp.exits.map((exit) => exit.name)).toContain("Dorms V-Ex");
    for (const { image } of customs.drawing!.floors) {
      if (image !== null) expect((await request.get(`/maps/${image}`)).status()).toBe(200);
    }
  });

  test("is served with the site's numbers, counted from those files", async ({ request }) => {
    const response = await request.get("/data/site.json");
    expect(response.status()).toBe(200);
    const data = parseSiteData(await response.json());
    expect(data).toMatchObject({ source: "fixtures", dataAsOf: SNAPSHOT.dataAsOf });
    expect(data.counts).toMatchObject({
      rounds: fixtureItemCount("ItemPropertiesAmmo") - 1,
      quests: fixtureQuestCount(),
      stations: fixtureStationCount(),
      maps: 14,
    });
    const streets = { slug: "streets-of-tarkov", name: "Streets of Tarkov", shortName: "Streets" };
    expect(data.maps).toContainEqual(streets);
  });

  test("says when its data was taken and asks upstream for prices only", async ({ page }) => {
    const upstream: string[] = [];
    page.on("request", (request) => {
      const url = new URL(request.url());
      if (url.hostname === "json.tarkov.dev") upstream.push(url.pathname);
    });

    await startBuild(page);

    const label = new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(SNAPSHOT.dataAsOf));
    // The prices line carries a timestamp too: from the same capture here, so the same one.
    const dataLine = page.getByText(/^Data as of/);
    await expect(dataLine).toBeVisible();
    await expect(dataLine.locator(`time[datetime="${SNAPSHOT.dataAsOf}"]`)).toHaveText(label);

    await page.waitForLoadState("networkidle");
    expect([...new Set(upstream)]).toEqual(["/regular/items"]);
  });

  test("a shared build's part the game data no longer holds is orphaned, not lost", async ({
    page,
  }) => {
    await openShared(page, "abcd2346", {
      version: 6,
      weaponId: "5447a9cd4bdc2dbd208b4567",
      attachments: {
        mod_reciever: "55d355e64bdc2d962f8b4569",
        mod_stock: BOGUS_PART,
      },
      orphaned: [],
      createdAt: "2026-10-16T00:00:00.000Z",
    });

    expect(await sharedNames(page)).toHaveLength(1);
    await expect(problems(page)).toContainText("A part of this build is no longer in the game.");
  });

  test("a tab opened before a deploy is told to reload", async ({ page }) => {
    await page.route("**/data/builder-snapshot.json", async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as Record<string, unknown>;
      await route.fulfill({ response, json: { ...body, schema: 999 } });
    });
    await page.goto("/builds", { waitUntil: "networkidle" });
    await expect(page.getByText("Game data was updated. Reload the page.")).toBeVisible({
      timeout: 15_000,
    });
  });
});
