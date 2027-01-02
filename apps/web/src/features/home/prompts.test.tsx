// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderPage } from "../../test/render-page.js";
import { HomeMaps } from "./map-links.js";
import { HomePrompts } from "./prompts.js";

afterEach(cleanup);
const links = () =>
  screen
    .getAllByRole("link")
    .map((a) => [a.getAttribute("aria-label") ?? a.textContent, a.getAttribute("href")]);

describe("HomePrompts", () => {
  it("asks for what isn't set, in one order, each to its page", async () => {
    await renderPage(<HomePrompts wants={["builds", "hideout", "level", "quests", "import"]} />);
    expect(links().map(([, href]) => href)).toEqual([
      "/profile#tarkovtracker",
      "/profile",
      "/quests",
      "/hideout",
      "/builds",
    ]);
    expect(screen.getByRole("link", { name: /^Import from TarkovTracker/ })).toBeVisible();
    expect(screen.getByRole("link", { name: /^Set your level/ })).toBeVisible();
  });

  it("says what a hideout is for once there are quests", async () => {
    await renderPage(<HomePrompts wants={["hideout"]} />);
    expect(screen.getByRole("link")).toHaveAccessibleName(/which items to keep for it/);
  });

  it("is nothing with nothing to ask", async () => {
    await renderPage(<HomePrompts wants={[]} />);
    expect(screen.queryByRole("region")).not.toBeInTheDocument();
  });
});

describe("HomeMaps", () => {
  it("opens each map", async () => {
    const maps = [{ slug: "streets-of-tarkov", name: "Streets of Tarkov", shortName: "Streets" }];
    await renderPage(<HomeMaps maps={maps} />);
    expect(screen.getByRole("region", { name: "Open a map" })).toBeVisible();
    expect(links()).toEqual([["Streets", "/maps?map=streets-of-tarkov"]]);
  });
});
