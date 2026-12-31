import { test, expect } from "./upstream.js";
import { card, choosePreset, M4A1_LABEL, pickWeapon, weaponPicker } from "./builder-helpers.js";

/**
 * The picker names the weapon on screen even when the profile cannot buy it (#222), and no two
 * cards for one part's slots read the same (#223).
 */

const M4A1 = "5447a9cd4bdc2dbd208b4567";

test.describe("Builder weapon picker and slot labels", () => {
  test.describe("on a fresh profile in progression", () => {
    test.use({ playerProfile: "fresh" });

    test("a shared build of a locked weapon keeps it selected, marked locked", async ({ page }) => {
      // A fresh profile lands in theorycraft, where nothing is locked; the locked current
      // weapon (#222) is a progression state, so this visitor chose progression on LL1.
      await page.addInitScript(() => window.localStorage.setItem("tg:builder-mode", "progression"));
      await page.route("**/api/builds/abcd2348", (route) =>
        route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            version: 6,
            weaponId: M4A1,
            attachments: {},
            orphaned: [],
            createdAt: "2026-10-16T00:00:00.000Z",
          }),
        }),
      );
      await page.goto("/builder/abcd2348", { waitUntil: "networkidle" });

      const picker = weaponPicker(page);
      await expect(picker).toHaveValue(M4A1_LABEL, { timeout: 15_000 });
      // The closed picker says what locks the weapon on screen, and so does its option.
      await expect(
        page.getByText("Locked · Peacekeeper LL2 barter", { exact: true }).first(),
      ).toBeVisible();
      await picker.click();
      await expect(page.getByRole("listbox").getByRole("option", { selected: true })).toHaveText(
        `${M4A1_LABEL}Locked · Peacekeeper LL2 barter`,
      );
      await expect(
        page.getByRole("button", { name: "My progression…", pressed: true }),
      ).toBeVisible();
    });
  });

  test("no two cards for one part's slots read the same on the M4A1", async ({ page }) => {
    await page.goto("/builder", { waitUntil: "networkidle" });
    await pickWeapon(page);
    await expect(card(page, "mod_reciever/mod_barrel")).toBeVisible({ timeout: 15_000 });
    // A handguard with several rails that are the same slot but for its place.
    await choosePreset(page, /^M4A1 SOPMOD II/);

    const cards = await page.locator("[data-card-path]").evaluateAll((nodes) =>
      nodes.map((node) => ({
        path: node.getAttribute("data-card-path") ?? "",
        // "Rail section 2: CASV 6, …" or "Add rail section 2, …": what the slot is called.
        slot: (node.querySelector("button")?.getAttribute("aria-label") ?? "")
          .replace(/^Add /, "")
          .split(/[:,]/)[0]!
          .toLowerCase(),
      })),
    );
    const byParent = new Map<string, string[]>();
    for (const { path, slot } of cards) {
      const parent = path.split("/").slice(0, -1).join("/");
      byParent.set(parent, [...(byParent.get(parent) ?? []), slot]);
    }
    expect(byParent.get("")).toHaveLength(6);
    expect(byParent.size).toBeGreaterThan(1);
    for (const [parent, slots] of byParent) {
      expect(new Set(slots).size, `slots under "${parent}": ${slots.join(", ")}`).toBe(
        slots.length,
      );
    }
  });
});
