import type { Page } from "@playwright/test";
import { test, expect, expectNoLiveThirdParty, installUpstreamBoundary } from "./upstream.js";
import { capturedItemName } from "./upstream-fixtures.js";
import {
  buildName,
  expectFitted,
  expectPreset,
  fittedNames,
  openShared,
  problems,
  renameBuild,
  saveCopy,
  shareBuild,
  sharedNames,
  startBuild,
  swapIn,
} from "./builder-helpers.js";

/**
 * Share links: what a reader opens is the build that was shared.
 *
 * The round trip goes through the real stack (the Pages Function, the builds-api Worker and its
 * KV) and makes the suite's one build write per run. builds-api admits 20 writes per IP per UTC
 * day, and the suite's other writes are two pairs in `smoke.spec.ts`.
 *
 * The older versions are served by `page.route`. Shared builds live in KV with no expiry, so a
 * v3, v4 or v5 record written years ago must still open with every part, its name and its
 * author's progression.
 */

const M4A1 = "5447a9cd4bdc2dbd208b4567";
const MOE_GRIP = "55802f5d4bdc2dac148b458f";
const MOE_GRIP_NAME = "AR-15 Magpul MOE pistol grip (Black)";
const PMAG = "55802d5f4bdc2dac148b458e";
const PMAG_NAME = "AR-15 5.56x45 Magpul PMAG 30 GEN M3 W STANAG 30-round magazine";

/** The captured SOPMOD II preset's parts: nineteen, nested five slots deep. */
const SOPMOD_II: Readonly<Record<string, string>> = {
  mod_pistol_grip: "5a339805c4a2826c6e06d73d",
  mod_magazine: PMAG,
  mod_reciever: "55d355e64bdc2d962f8b4569",
  "mod_reciever/mod_scope": "57aca93d2459771f2c7e26db",
  "mod_reciever/mod_barrel": "55d35ee94bdc2d61338b4568",
  "mod_reciever/mod_barrel/mod_muzzle": "56ea8180d2720bf2698b456a",
  "mod_reciever/mod_barrel/mod_muzzle/mod_muzzle": "57da93632459771cb65bf83f",
  "mod_reciever/mod_barrel/mod_gas_block": "56eabcd4d2720b66698b4574",
  "mod_reciever/mod_handguard": "55f84c3c4bdc2d5f408b4576",
  "mod_reciever/mod_handguard/mod_scope": "5649a2464bdc2d91118b45a8",
  "mod_reciever/mod_handguard/mod_scope/mod_scope": "58d39d3d86f77445bb794ae7",
  "mod_reciever/mod_handguard/mod_scope/mod_scope/mod_scope": "58d399e486f77442e0016fe7",
  "mod_reciever/mod_handguard/mod_tactical001": "544909bb4bdc2d6f028b4577",
  "mod_reciever/mod_handguard/mod_handguard": "638f1ff84822287cad04be9d",
  "mod_reciever/mod_handguard/mod_handguard/mod_foregrip": "58c157be86f77403c74b2bb6",
  mod_stock: "5649be884bdc2d79388b4577",
  "mod_stock/mod_stock_000": "58d2946386f774496974c37e",
  "mod_stock/mod_stock_000/mod_stock": "58d2912286f7744e27117493",
  mod_charge: "55d44fd14bdc2d962f8b456e",
};
const SOPMOD_II_COUNT = Object.keys(SOPMOD_II).length;

const STATS = [
  "Ergonomics",
  "Vert. recoil",
  "Horiz. recoil",
  "Weight, kg",
  "Accuracy, MOA",
  "Muzzle velocity",
  "Sight range, m",
  "Magazine",
] as const;

/** Every stat the page shows, label to value. */
async function stats(page: Page): Promise<Record<string, string>> {
  await page.getByText("More stats", { exact: true }).click();
  const out: Record<string, string> = {};
  for (const label of STATS) {
    out[label] = await page
      .locator("dl > div")
      .filter({ has: page.locator("dt").getByText(label, { exact: true }) })
      .locator("dd")
      .first()
      .innerText();
  }
  return out;
}

// A reader who has set no profile.
test.use({ playerProfile: "fresh" });

test.describe("share links", () => {
  test("a shared build opens in a fresh browser with the same weapon, parts and stats", async ({
    page,
    browser,
  }) => {
    await startBuild(page);
    await expectPreset(page, /^M4A1 Carbine/);
    await swapIn(page, "mod_pistol_grip", MOE_GRIP_NAME);
    await swapIn(page, "mod_magazine", PMAG_NAME);
    await expectFitted(page, 12);
    await renameBuild(page, "Round trip");

    const sharedParts = await fittedNames(page);
    const sharedStats = await stats(page);
    // What the reader must match is really on the page: the swapped parts, and a value for
    // every stat.
    expect(sharedParts.mod_pistol_grip).toBe(MOE_GRIP_NAME);
    expect(sharedParts.mod_magazine).toBe(PMAG_NAME);
    for (const label of STATS) expect(sharedStats[label], label).toMatch(/\d/);

    const posted = page.waitForResponse(
      (r) => r.request().method() === "POST" && new URL(r.url()).pathname === "/api/builds",
    );
    await shareBuild(page);
    const response = await posted;
    expect(response.status()).toBe(201);
    const { id } = (await response.json()) as { id: string };
    expect(response.request().postDataJSON()).toMatchObject({
      version: 6,
      weaponId: M4A1,
      attachments: { mod_pistol_grip: MOE_GRIP, mod_magazine: PMAG },
      name: "Round trip",
    });

    // A visitor with nothing stored: no builds and no profile.
    const context = await browser.newContext();
    try {
      const reader = await context.newPage();
      const escaped = await installUpstreamBoundary(reader, "fresh");
      await reader.goto(`/builder/${id}`, { waitUntil: "networkidle" });

      await expect(buildName(reader, "Round trip")).toBeVisible();
      await expect(reader.getByText("Shared build, 12 parts")).toBeVisible();
      expect((await sharedNames(reader)).sort()).toEqual(Object.values(sharedParts).sort());
      expect(await stats(reader)).toEqual(sharedStats);

      // Theirs to change once they save a copy, part for part. The link's build stays as it was.
      await saveCopy(reader);
      expect(await fittedNames(reader)).toEqual(sharedParts);
      await expect(buildName(reader, "Round trip")).toBeVisible();
      await reader.goBack();
      await expect(reader.getByText("Shared build, 12 parts")).toBeVisible();
      expectNoLiveThirdParty(escaped);
    } finally {
      await context.close();
    }
  });

  const PROFILE = {
    mode: "advanced",
    traders: {
      prapor: 4,
      therapist: 4,
      skier: 4,
      peacekeeper: 4,
      mechanic: 4,
      ragman: 4,
      jaeger: 4,
    },
    flea: true,
  };

  for (const [version, id] of [
    [3, "abcd2373"],
    [4, "abcd2374"],
    [5, "abcd2375"],
  ] as const) {
    test(`a v${version} share link opens with every part, its name and its author's profile`, async ({
      page,
    }) => {
      await openShared(page, id, {
        version,
        weaponId: M4A1,
        attachments: SOPMOD_II,
        orphaned: [],
        createdAt: "2026-01-15T00:00:00.000Z",
        // v3 predates names and descriptions, and every v3-v5 record predates `level`.
        ...(version >= 4 ? { name: `v${version} SOPMOD`, description: "Saved long ago" } : {}),
        // v5 renamed the Gunsmith quests; v3 and v4 records still carry the retired names.
        profileSnapshot: {
          ...PROFILE,
          completedQuests: [version === 5 ? "gunsmith-master-part-2" : "gunsmith-part-2"],
        },
      });
      const name = version >= 4 ? `v${version} SOPMOD` : "M4A1 build";
      await expect(buildName(page, name)).toBeVisible();
      await expect(page.getByText("Saved long ago")).toHaveCount(version >= 4 ? 1 : 0);
      expect(await sharedNames(page)).toHaveLength(SOPMOD_II_COUNT);
      await expect(problems(page)).toHaveCount(0);
      // Priced as the author had it, for a reader who has set nothing. The link has no level, so
      // none is stated.
      await expect(
        page.getByText("Prices are the cheapest at traders LL4, as the author had when sharing."),
      ).toBeVisible();

      // Every part in the slot it was saved in, by name: a migration that moved or swapped
      // parts would still fit nineteen of them.
      await saveCopy(page);
      await expectFitted(page, SOPMOD_II_COUNT);
      expect(await fittedNames(page)).toEqual(
        Object.fromEntries(
          Object.entries(SOPMOD_II).map(([path, itemId]) => [path, capturedItemName(itemId)]),
        ),
      );
      // The author's profile is not taken for the reader's.
      expect(await page.evaluate(() => localStorage.getItem("tg:player-profile"))).toBeNull();
    });
  }

  test("a reader's own profile decides what is locked", async ({ page }) => {
    const LL1 = { ...PROFILE, mode: "basic", flea: false, level: 5 };
    LL1.traders = {
      prapor: 1,
      therapist: 1,
      skier: 1,
      peacekeeper: 1,
      mechanic: 1,
      ragman: 1,
      jaeger: 1,
    };
    await page.addInitScript(
      (profile) => localStorage.setItem("tg:player-profile", profile),
      JSON.stringify(LL1),
    );
    await openShared(page, "abcd2376", {
      version: 5,
      weaponId: M4A1,
      attachments: SOPMOD_II,
      orphaned: [],
      createdAt: "2026-01-15T00:00:00.000Z",
      profileSnapshot: PROFILE,
    });
    await expect(
      page.getByText("Prices are the cheapest you can get at level 5, traders LL1."),
    ).toBeVisible();
    await expect(problems(page)).toContainText("and you have LL1.");
  });

  test("a link to no build says so, and leads to your builds", async ({ page }) => {
    await page.route("**/api/builds/zzzzzzzz", (route) => route.fulfill({ status: 404, body: "" }));
    await page.goto("/builder/zzzzzzzz", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1, name: "Build not found" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Go to your builds" })).toBeVisible();
  });
});
