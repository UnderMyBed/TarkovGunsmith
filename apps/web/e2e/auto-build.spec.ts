import { M4A1_24 } from "../src/test/m4a1-24.js";
import { test, expect } from "./upstream.js";
import {
  allParts,
  autoFigure,
  autoPanel,
  autoPick,
  buildName,
  EDITOR,
  expectAutoBuilds,
  expectFitted,
  expectLocked,
  fittedNames,
  lockPart,
  openAutoBuild,
  openM4A1With24Parts,
  startBuild,
  problems,
  shareBuild,
  stat,
  applyAutoBuild,
} from "./builder-helpers.js";

/**
 * Auto build, with the real solver in its real worker, on the captured game data. The solver's own
 * answers are pinned in `packages/optimizer`; these check what the page does with them.
 */

const LOCKED = [
  "mod_magazine",
  "mod_reciever/mod_scope",
  "mod_reciever/mod_scope/mod_scope",
  "mod_reciever/mod_barrel",
];

test.describe("Auto build", () => {
  test("keeps the locked parts, applies a pick, shares it, and undoes it", async ({ page }) => {
    await openM4A1With24Parts(page);
    for (const path of LOCKED) await lockPart(page, path);
    const before = await fittedNames(page);

    await openAutoBuild(page);
    await expect(
      autoPanel(page, "options")
        .getByRole("list", { name: "Kept and left out" })
        .getByRole("listitem"),
    ).toHaveCount(4);
    await expect(autoPanel(page, "result").getByRole("heading")).toHaveText("Balanced");
    await autoPick(page, "Highest ergonomics").click();
    await expect(autoPanel(page, "result")).toContainText(
      "It keeps the PMAG D60, which you can't buy.",
    );
    const ergonomics = /^[\d.]+/.exec((await autoFigure(page, "Ergonomics").textContent())!)![0];

    await applyAutoBuild(page);
    await expect(page).toHaveURL(EDITOR);
    await expect(
      page.getByText("Your build is now the one you picked. Undo takes it back."),
    ).toBeVisible();
    await expect(stat(page, "Ergonomics").locator("dd").first()).toHaveText(ergonomics);
    for (const path of LOCKED) await expectLocked(page, path);

    // The applied build is the build: Share sends it, with the locked parts in it.
    let shared: { attachments: Record<string, string> } | null = null;
    await page.route("**/api/builds", (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      shared = route.request().postDataJSON() as typeof shared;
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ id: "abcd2400", url: "/api/builds/abcd2400" }),
      });
    });
    await shareBuild(page);
    for (const path of LOCKED) expect(shared!.attachments[path]).toBe(M4A1_24[path]);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expectFitted(page, 24);
    expect(await fittedNames(page)).toEqual(before);
  });

  test("every pick is a complete build with nothing that clashes", async ({ page }) => {
    await startBuild(page);
    for (const name of ["Lowest recoil", "Balanced", "Highest ergonomics"]) {
      await openAutoBuild(page);
      await autoPick(page, name).click();
      await applyAutoBuild(page);
      // The page flags an empty required slot, or two parts that clash.
      await expect(problems(page)).toHaveCount(0);
      await page.getByRole("button", { name: "Undo", exact: true }).click();
    }
  });

  test("the applied build has what it was asked for", async ({ page }) => {
    await startBuild(page);
    await openAutoBuild(page);
    const options = autoPanel(page, "options");
    const suppressor = options.getByRole("switch", { name: "Suppressor" });
    await expect(suppressor).not.toBeChecked();
    await suppressor.check();
    await options.getByRole("switch", { name: "Foregrip" }).check();
    await options.getByRole("radio", { name: "60" }).check();
    await expectAutoBuilds(page);
    await applyAutoBuild(page);

    // Opened again, Auto build starts from what the build has.
    await page.reload({ waitUntil: "networkidle" });
    await openAutoBuild(page);
    await expect(suppressor).toBeChecked();
    await expect(options.getByRole("switch", { name: "Foregrip" })).toBeChecked();
    await expect(options.getByRole("radio", { name: "60" })).toBeChecked();
  });

  test("the applied build has the part that was kept and not the one left out", async ({
    page,
  }) => {
    await openM4A1With24Parts(page);
    await openAutoBuild(page);
    // By itself it picks the other way round.
    const parts = autoPanel(page, "parts");
    await expect(parts.getByTitle(/PRS GEN3 stock \(Black\)/)).toHaveCount(1);
    await expect(parts.getByTitle(/Colt A2 pistol grip/)).toHaveCount(0);

    const options = autoPanel(page, "options");
    const search = options.getByRole("searchbox", { name: "Parts to keep or leave out" });
    await search.fill("colt a2 pistol grip");
    await options.getByRole("button", { name: /^Keep / }).click();
    await search.fill("prs gen3 stock (black)");
    await options.getByRole("button", { name: /^Leave out / }).click();
    await expect(
      options.getByRole("list", { name: "Kept and left out" }).getByRole("listitem"),
    ).toHaveCount(2);
    await expect(parts.getByTitle(/Colt A2 pistol grip/)).toHaveCount(1);
    await applyAutoBuild(page);
    const fitted = Object.values(await fittedNames(page)).join("; ");
    expect(fitted).toContain("Colt A2 pistol grip");
    expect(fitted).not.toContain("PRS GEN3 stock (Black)");
  });

  test("a spend limit nothing fits says so, and clearing it brings the builds back", async ({
    page,
  }) => {
    await startBuild(page);
    await openAutoBuild(page);
    const limit = autoPanel(page, "options").getByRole("textbox", { name: "What you'll spend" });
    await limit.fill("1");
    const alert = autoPanel(page, "builds").getByRole("alert");
    await expect(alert).toContainText(/^The gun alone costs you ₽[\d,]+, over your ₽1 limit\./);
    await expect(autoPanel(page, "result")).toHaveCount(0);
    await alert.getByRole("button", { name: "Clear the spend limit" }).click();
    await expectAutoBuilds(page);
    await expect(limit).toHaveValue("");
    await expect(autoPanel(page, "result")).toBeVisible();
  });

  test("Back, by button and by browser, keeps the build and what was asked", async ({ page }) => {
    await openM4A1With24Parts(page);
    const before = await fittedNames(page);
    await openAutoBuild(page);
    const foregrip = autoPanel(page, "options").getByRole("switch", { name: "Foregrip" });
    await foregrip.uncheck();

    await page.getByRole("button", { name: "Back to the build" }).click();
    await expect(page).toHaveURL(EDITOR);
    await expect(page.getByRole("button", { name: "Auto build", exact: true })).toBeFocused();
    expect(await fittedNames(page)).toEqual(before);
    await openAutoBuild(page);
    await expect(foregrip).not.toBeChecked();

    await page.goBack();
    await expect(allParts(page)).toBeVisible();
    expect(await fittedNames(page)).toEqual(before);
    await page.goForward();
    await expectAutoBuilds(page);
    await expect(foregrip).not.toBeChecked();
  });

  test("a link opens it, and a link to no build says so", async ({ page }) => {
    await openM4A1With24Parts(page);
    await page.goto("/builds/night?view=auto");
    await expectAutoBuilds(page);
    await page.getByRole("button", { name: "Back to the build" }).click();
    await expect(page).toHaveURL(EDITOR);
    await expectFitted(page, 24);

    await page.goto("/builds/nowhere?view=auto");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(autoPanel(page, "options")).toHaveCount(0);
  });

  test("works in the background: the page answers, and leaving stops it", async ({ page }) => {
    await startBuild(page);
    // On the captured data every search takes milliseconds, so the first worker never answers.
    const script = /\/assets\/auto-build\.worker-[^/]+\.js$/;
    await page.route(script, (route) =>
      route.fulfill({ contentType: "text/javascript", body: "self.onmessage = () => {};" }),
    );
    await page.getByRole("button", { name: "Auto build", exact: true }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Working out the best builds" }),
    ).toBeAttached();
    const solvers = () => page.workers().filter((w) => script.test(w.url()));
    await expect.poll(() => solvers().length).toBe(1);

    await page.getByRole("button", { name: "Back to the build" }).click();
    await expect(page.getByRole("searchbox")).toBeVisible();
    await expect.poll(() => solvers().length).toBe(0);
    await page.unroute(script);
    await openAutoBuild(page);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("the chart picks the nearest build to where it is pressed", async ({ page }) => {
    await openM4A1With24Parts(page);
    await openAutoBuild(page);
    const points = autoPanel(page, "builds")
      .getByRole("group", { name: /^Every build found/ })
      .getByRole("button");
    // The least recoil, which is not what is picked to begin with.
    await expect(points.first()).toHaveAttribute("aria-pressed", "false");
    const at = (await points.first().boundingBox())!;
    // Beside the dot rather than on it.
    await page.mouse.click(at.x - 6, at.y + at.height / 2);
    await expect(points.first()).toHaveAttribute("aria-pressed", "true");
    await expect(autoPanel(page, "result").getByRole("heading")).toHaveText("Lowest recoil");
  });

  test("opens the pick as a new build, and leaves yours", async ({ page }) => {
    await openM4A1With24Parts(page);
    await openAutoBuild(page);
    await autoPick(page, "Lowest recoil").click();
    await autoPanel(page, "result").getByRole("button", { name: "Open as a new build" }).click();
    await expect(buildName(page, "Auto build, lowest recoil")).toBeVisible();
    await expect(page).toHaveURL(EDITOR);
    await expect(page).not.toHaveURL(/night/);
    await page.goto("/builds/night");
    await expectFitted(page, 24);
  });

  test("Compare opens the pick next to yours, and Back keeps what was asked", async ({ page }) => {
    await openM4A1With24Parts(page);
    await openAutoBuild(page);
    await autoPanel(page, "options").getByRole("switch", { name: "Foregrip" }).uncheck();
    await expectAutoBuilds(page);
    await autoPick(page, "Highest ergonomics").click();
    await autoPanel(page, "result").getByRole("button", { name: "Compare with mine" }).click();
    await expect(page).toHaveURL(/\/builder\/compare$/);
    await expect(page.getByRole("region", { name: "Left build" })).toContainText("24 parts, yours");
    await expect(
      page
        .getByRole("region", { name: "Right build" })
        .getByRole("heading", { name: /^Auto build, highest ergonomics/ }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("region", { name: "Stats" })
        .getByRole("row")
        .filter({ has: page.getByRole("rowheader", { name: "Ergonomics" }) }),
    ).toContainText(/[\d.]+ better/);

    await page.goBack();
    await expectAutoBuilds(page);
    await expect(
      autoPanel(page, "options").getByRole("switch", { name: "Foregrip" }),
    ).not.toBeChecked();
  });
});
