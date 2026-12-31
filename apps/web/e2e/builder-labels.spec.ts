import { test, expect } from "./upstream.js";
import { card, choosePreset, startBuild } from "./builder-helpers.js";

/** No two cards for one part's slots read the same (#223). */

test.describe("Builder slot labels", () => {
  test("no two cards for one part's slots read the same on the M4A1", async ({ page }) => {
    await startBuild(page);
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
