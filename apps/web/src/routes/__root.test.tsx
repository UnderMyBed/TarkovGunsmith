// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LL2_PROFILE } from "../test/m4a1-24.js";
import { renderRoute } from "../test/render-route.js";
import { setTestProfile } from "../test/saved-build.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("__root shell (header, footer)", () => {
  it("has the wordmark, the pages, and where the player stands", async () => {
    await renderRoute("/");

    expect(screen.getByRole("link", { name: "TarkovGunsmith" })).toHaveAttribute("href", "/");
    const nav = within(screen.getByRole("navigation"));
    expect(nav.getAllByRole("link").map((el) => el.textContent)).toEqual([
      "Builds",
      "Ammo",
      "Quests",
      "Hideout",
      "Maps",
    ]);
    expect(nav.getByRole("link", { name: "Builds" })).toHaveAttribute("href", "/builds");
    expect(screen.getByRole("link", { name: "Set your level" })).toHaveAttribute(
      "href",
      "/profile",
    );
  });

  it("says the player's level and traders once they are set", async () => {
    setTestProfile(LL2_PROFILE);
    await renderRoute("/");
    expect(screen.getByRole("link", { name: "Level 26, traders LL2" })).toBeInTheDocument();
    cleanup();

    setTestProfile({ ...LL2_PROFILE, traders: { ...LL2_PROFILE.traders, prapor: 4 } });
    await renderRoute("/");
    expect(screen.getByRole("link", { name: "Level 26, traders LL2 to LL4" })).toBeInTheDocument();
  });

  it.each(["/builds", "/builds/mine", "/builder/abcdefgh", "/builder/compare"])(
    "marks Builds as the current page on %s",
    async (path) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(() => new Promise<Response>(() => {})),
      );
      await renderRoute(path);
      expect(
        within(screen.getByRole("navigation")).getByRole("link", { name: "Builds" }),
      ).toHaveAttribute("aria-current", "page");
    },
  );

  it.each(["Ammo", "Quests", "Hideout"])(
    "marks %s as the current page on its own",
    async (name) => {
      await renderRoute(`/${name.toLowerCase()}`);
      const current = within(screen.getByRole("navigation"))
        .getAllByRole("link")
        .filter((link) => link.getAttribute("aria-current") === "page");
      expect(current.map((link) => link.textContent)).toEqual([name]);
    },
  );

  it.each(["/", "/profile"])("marks nothing as current on %s", async (path) => {
    await renderRoute(path);
    expect(
      within(screen.getByRole("navigation")).getByRole("link", { name: "Builds" }),
    ).not.toHaveAttribute("aria-current");
  });

  /**
   * Issue #174, defect 3. <main> was a bare element with no id and the page had no way to
   * bypass the masthead and nav.
   */
  describe("skip link (issue #174)", () => {
    it("is the first focusable element on the page and targets a focusable <main>", async () => {
      const user = userEvent.setup();
      await renderRoute("/");

      await user.tab();

      const skip = screen.getByRole("link", { name: "Skip to content" });
      expect(skip).toHaveFocus();
      expect(skip).toHaveAttribute("href", "#main-content");

      // The href has to resolve to a real element, and that element has to be focusable —
      // a fragment target with no tabindex leaves focus on the link, so the next Tab
      // resumes in the nav the user just asked to skip.
      const main = document.querySelector("main");
      expect(main).toHaveAttribute("id", "main-content");
      expect(main).toHaveAttribute("tabindex", "-1");
    });
  });

  it("renders the footer GitHub link opening in a new tab", async () => {
    await renderRoute("/");

    const link = screen.getByRole("link", { name: /GitHub/ });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noreferrer");
    expect(link).toHaveAttribute("href", "https://github.com/UnderMyBed/TarkovGunsmith");
  });
});
