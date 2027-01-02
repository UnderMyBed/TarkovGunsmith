// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import type { HideoutData, HideoutLog } from "@tarkov/data";
import { capturedHideoutData } from "../../test/captured-data.js";
import { renderPage } from "../../test/render-page.js";
import { DATA, DESIGN_GATE, DESIGN_LOG, logOf } from "../hideout/testing.js";
import { progressOf } from "../quests/testing.js";
import { HomeHideout } from "./hideout-panel.js";
import { homeHideout } from "./hideout-view.js";

let captured: HideoutData;
beforeAll(async () => {
  captured = await capturedHideoutData();
});
afterEach(cleanup);

const show = async (data: HideoutData, log: HideoutLog) => {
  const view = homeHideout(data, log, DESIGN_GATE, undefined, progressOf());
  await renderPage(<HomeHideout view={view} />);
  return within(screen.getByRole("region", { name: "Hideout" }));
};
const headings = () => screen.getAllByRole("heading", { level: 3 }).map((one) => one.textContent);
const paramsOf = (link: HTMLElement) =>
  Object.fromEntries(new URL((link as HTMLAnchorElement).href).searchParams);

describe("the hideout on Home", () => {
  it("lists the design player's upgrades and crafts, each a link that opens it", async () => {
    const panel = await show(DATA, DESIGN_LOG);
    expect(headings()).toEqual([
      "Ready to build",
      "Crafts for what you need",
      "Still missing items",
    ]);
    const rest = panel.getByRole("link", { name: /^Rest Space 3/ });
    expect(paramsOf(rest)).toEqual({ upgrade: "rest-space 3" });
    expect(rest).toHaveAccessibleName("Rest Space 3 You have everything for it Takes 2 hours");
    expect(paramsOf(panel.getByRole("link", { name: /^Lavatory 3/ }))).toEqual({
      upgrade: "lavatory 3",
    });
    const made = DATA.crafts.map(({ id }) => id);
    expect(made).toContain(paramsOf(panel.getByRole("link", { name: /^Electric motor/ }))["craft"]);
    expect(panel.getByRole("link", { name: "All upgrades" })).toHaveAttribute("href", "/hideout");
    expect(
      panel.getByText("And 5 more you can work on. 14 wait for other stations."),
    ).toBeVisible();
  });

  it("shows no heading with nothing under it", async () => {
    await show(captured, logOf());
    for (const heading of screen.getAllByRole("heading", { level: 3 })) {
      const list = screen.getByRole("list", { name: heading.textContent ?? "" });
      expect(within(list).getAllByRole("link").length).toBeGreaterThan(0);
    }
  });

  it("says when everything is built", async () => {
    const levels = Object.fromEntries(
      captured.stations.map(({ slug, levels: all }) => [slug, all.length]),
    );
    const panel = await show(captured, logOf(levels));
    expect(panel.getByText("Everything is built.")).toBeVisible();
    expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
  });
});
