// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, it, expect } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { renderRoute } from "../test/render-route.js";

afterEach(() => cleanup());

describe("/ (landing page)", () => {
  it("renders the hero heading and the primary CTA and no simulator link", async () => {
    await renderRoute("/");

    expect(screen.getByText("Know the numbers.")).toBeInTheDocument();

    const openBuilder = screen.getByRole("link", { name: "Open the Builder" });
    expect(openBuilder).toHaveAttribute("href", "/builds");

    expect(screen.queryByRole("link", { name: "Run a simulation" })).toBeNull();
    expect(document.querySelector('a[href="/sim"]')).toBeNull();
  });

  it("links to Compare, and to Auto build's guns", async () => {
    await renderRoute("/");

    expect(screen.getByRole("link", { name: "or compare two builds" })).toHaveAttribute(
      "href",
      "/builder/compare",
    );
    expect(screen.getByRole("link", { name: "Pick a gun" })).toHaveAttribute("href", "/builds");
  });

  it("says what the site does", async () => {
    await renderRoute("/");
    const features = screen.getByRole("region", { name: "What TarkovGunsmith does" });
    expect(
      within(features)
        .getAllByRole("heading", { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(["Your builds", "One profile", "Buy list", "Share and compare"]);
  });
});
