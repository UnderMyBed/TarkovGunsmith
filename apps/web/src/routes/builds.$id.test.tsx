// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DEFAULT_PROFILE, SnapshotVersionError, type BuilderDataSource } from "@tarkov/data";
import { readSides } from "../features/builder/compare/compare-sides.js";
import { readSavedBuild } from "../features/builds/saved-builds.js";
import { cardFor, fittedParts, optionFor, statOf } from "../test/build-page.js";
import { renderRoute } from "../test/render-route.js";
import { saveTestBuild, setTestProfile } from "../test/saved-build.js";
import { createTestBuilderData } from "../test/test-builder-data.js";
import { createTestClient } from "../test/test-client.js";

/* The editor of one saved build, through the real `/builds/:id` route: the page's own parts, and
 * what it stores. What the bench does with a build is `bench.test.tsx`'s. */

const GUN = "w-m4a1";
const STOCK_PARTS = { mod_muzzle: "mod-muzzle", mod_stock: "mod-stock" };
const KEY = "tg:build:mine";
const heading = (name: string) => screen.findByRole("heading", { level: 1, name });
/** The bench is up: the gun's slots and parts are in, after its name. */
const bench = () => screen.findByRole("region", { name: "All parts" });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe("/builds/$id", () => {
  it("shows the bare gun's own stats and its open slots", async () => {
    await renderRoute(saveTestBuild({ weaponId: GUN }));
    expect(await heading("M4A1 build")).toBeInTheDocument();
    await bench();
    expect(cardFor("Add muzzle")).toBeInTheDocument();
    expect(cardFor("Add stock")).toBeInTheDocument();
    // The bare gun item's own stats, as upstream publishes them, not an assembled weapon's:
    // #213 shipped from a fixture that gave the receiver 3.4 kg and 47 ergonomics.
    expect(statOf("Ergonomics")).toHaveTextContent(/^48$/);
    expect(statOf("Vert. recoil")).toHaveTextContent(/^119$/);
    expect(statOf("Horiz. recoil")).toHaveTextContent(/^342$/);
    expect(statOf("Weight, kg")).toHaveTextContent(/^0\.75$/);
  });

  it("counts everything as unlocked, and says so, until a profile is set", async () => {
    const path = saveTestBuild({ weaponId: GUN });
    const user = userEvent.setup();
    await renderRoute(path);
    await bench();
    expect(screen.getByRole("link", { name: "Set my level" })).toHaveAttribute("href", "/profile");
    await user.click(cardFor("Add stock"));
    expect(optionFor(/MOE Carbine stock \(FDE\)/)).toHaveTextContent("Peacekeeper LL3, ₽");
    cleanup();

    setTestProfile(DEFAULT_PROFILE);
    await renderRoute(path);
    await bench();
    expect(screen.queryByRole("link", { name: "Set my level" })).not.toBeInTheDocument();
    await user.click(cardFor("Add stock"));
    expect(optionFor(/MOE Carbine stock \(FDE\)/)).toHaveTextContent("Needs Peacekeeper LL3");
  });

  it("writes nothing on opening, and every edit as it is made", async () => {
    const path = saveTestBuild({ weaponId: GUN });
    const stored = localStorage.getItem(KEY);
    const user = userEvent.setup();
    await renderRoute(path);
    await bench();
    expect(localStorage.getItem(KEY)).toBe(stored);

    await user.click(cardFor("Add muzzle"));
    await user.click(within(optionFor(/Colt USGI A2/)).getByRole("button", { name: /^Fit / }));
    await user.click(screen.getByRole("button", { name: /^Lock / }));
    await user.click(screen.getByRole("button", { name: "Rename" }));
    await user.type(screen.getByLabelText("Build name"), "Night raid{Enter}");
    expect(readSavedBuild("mine")).toMatchObject({
      build: { attachments: { mod_muzzle: "mod-muzzle" }, name: "Night raid" },
      locked: ["mod_muzzle"],
    });
    cleanup();

    await renderRoute(path);
    expect(await heading("Night raid")).toBeInTheDocument();
    await waitFor(() => expect(fittedParts()).toHaveLength(1));
    expect(screen.getByRole("button", { name: /^Lock / })).toHaveAttribute("aria-pressed", "true");
  });

  it("says when the browser refuses to store an edit", async () => {
    const path = saveTestBuild({ weaponId: GUN, attachments: STOCK_PARTS });
    const user = userEvent.setup();
    await renderRoute(path);
    await bench();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    await user.click(screen.getAllByRole("button", { name: /^Lock / })[0]!);
    expect(await screen.findByRole("alert")).toHaveTextContent("Your changes aren't being saved");
  });

  it("follows another tab's change to the same build, and its removal", async () => {
    const path = saveTestBuild({ weaponId: GUN });
    await renderRoute(path);
    await bench();
    act(() => {
      saveTestBuild({ weaponId: GUN, attachments: STOCK_PARTS, name: "From the other tab" });
      window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    });
    expect(await heading("From the other tab")).toBeInTheDocument();
    await waitFor(() => expect(fittedParts()).toHaveLength(2));
    act(() => {
      localStorage.removeItem(KEY);
      window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    });
    expect(await heading("This build isn’t in this browser")).toBeInTheDocument();
  });

  it("says a build is elsewhere, can't be read, or lost its gun", async () => {
    await renderRoute("/builds/nothing");
    expect(await heading("This build isn’t in this browser")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to your builds" })).toHaveAttribute(
      "href",
      "/builds",
    );
    cleanup();

    localStorage.setItem(KEY, "{not json");
    await renderRoute("/builds/mine");
    expect(await heading("We can’t read this build")).toBeInTheDocument();
    expect(localStorage.getItem(KEY)).toBe("{not json");
    cleanup();

    await renderRoute(saveTestBuild({ weaponId: "w-gone", name: "Old faithful" }));
    expect(await heading("Old faithful")).toBeInTheDocument();
    expect(screen.getByText("This build's gun is no longer in the game.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Share" })).not.toBeInTheDocument();
  });

  it("hands the build to Compare", async () => {
    const user = userEvent.setup();
    const path = saveTestBuild({ weaponId: GUN, attachments: STOCK_PARTS });
    const { router } = await renderRoute(path);
    await bench();
    await user.click(screen.getByRole("button", { name: "Compare" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/builder/compare"));
    expect(readSides()).toEqual({ left: { saved: "mine" }, right: null });
    expect(await screen.findByRole("link", { name: "Back to the build" })).toHaveAttribute(
      "href",
      path,
    );
  });

  it("hands Compare the build itself when the browser won't save it", async () => {
    const user = userEvent.setup();
    const path = saveTestBuild({ weaponId: GUN, attachments: STOCK_PARTS });
    await renderRoute(path);
    await bench();
    const session = new Map<string, string>();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation((key) => session.get(key) ?? null);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
      if (this === localStorage) throw new Error("full");
      session.set(key, value);
    });
    await user.click(screen.getByRole("button", { name: "Rename" }));
    await user.type(screen.getByLabelText("Build name"), "Unsaved{Enter}");
    await user.click(screen.getByRole("button", { name: "Compare" }));
    expect(readSides().left).toMatchObject({ build: { name: "Unsaved" } });
  });
});

describe("/builds/$id sharing", () => {
  const clipboard = (writeText: () => Promise<void>) =>
    Object.defineProperty(window.navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
  const created = () =>
    new Response(JSON.stringify({ id: "abcdefgh", url: "ignored" }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });

  async function openShare() {
    const user = userEvent.setup();
    setTestProfile(DEFAULT_PROFILE);
    await renderRoute(saveTestBuild({ weaponId: GUN, attachments: STOCK_PARTS }));
    await bench();
    await user.click(screen.getByRole("button", { name: "Share" }));
    return { user, dialog: within(screen.getByRole("dialog", { name: "Share this build" })) };
  }

  it("sends nothing before Copy link, and a change after it drops the link", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const fetchMock = vi.fn().mockResolvedValue(created());
    vi.stubGlobal("fetch", fetchMock);
    const { user, dialog } = await openShare();
    clipboard(writeText);
    await user.type(dialog.getByLabelText("Notes"), "For night raids");
    await user.click(dialog.getByRole("checkbox", { name: /^Attach my progression/ }));
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(dialog.getByRole("button", { name: "Copy link" }));

    expect(await dialog.findByLabelText("Link copied")).toHaveValue(
      `${window.location.origin}/builder/abcdefgh`,
    );
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect([url, init.method]).toEqual(["/api/builds", "POST"]);
    expect(JSON.parse(init.body as string)).toMatchObject({
      attachments: STOCK_PARTS,
      description: "For night raids",
      profileSnapshot: { flea: false },
    });
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("/builder/abcdefgh"));

    await user.type(dialog.getByLabelText("Name"), "Night raid");
    expect(dialog.queryByLabelText("Link copied")).not.toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
  });

  it("gives the link to copy by hand when the clipboard refuses, and says when it can't be made", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 503 }))
        .mockResolvedValue(created()),
    );
    const { user, dialog } = await openShare();
    clipboard(() => Promise.reject(new Error("denied")));
    await user.click(dialog.getByRole("button", { name: "Copy link" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("The link couldn't be made.");
    await user.click(dialog.getByRole("button", { name: "Copy link" }));
    expect(await dialog.findByLabelText("Copy this link to share the build")).toHaveValue(
      `${window.location.origin}/builder/abcdefgh`,
    );
  });
});

describe("/builds/$id when the game data fails", () => {
  /** A source whose snapshot fails with `error` until `net.fail` is cleared, counting calls. */
  async function failingSource(error: Error) {
    const good = await createTestBuilderData(createTestClient());
    const net = { fail: true, calls: 0 };
    const source: BuilderDataSource = {
      ...good,
      snapshot: () => {
        net.calls++;
        return net.fail ? Promise.reject(error) : good.snapshot();
      },
    };
    return { source, net };
  }
  const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)));

  it("shows the error once, keeps the build, and opens it on Try again", async () => {
    const path = saveTestBuild({ weaponId: GUN, name: "Mine" });
    const stored = localStorage.getItem(KEY);
    const { source, net } = await failingSource(new Error("snapshot down"));
    const user = userEvent.setup();
    await renderRoute(path, { builderData: source });
    await wait(500);
    expect(net.calls).toBeLessThanOrEqual(2);
    expect(screen.getByText("Game data couldn't be loaded")).toBeInTheDocument();

    net.fail = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await heading("Mine")).toBeInTheDocument();
    expect(localStorage.getItem(KEY)).toBe(stored);
  });

  it("after a deploy, asks for a reload instead of retrying", async () => {
    const path = saveTestBuild({ weaponId: GUN });
    const { source, net } = await failingSource(new SnapshotVersionError(0));
    await renderRoute(path, { builderData: source });
    await wait(500);
    expect(net.calls).toBeLessThanOrEqual(2);
    expect(screen.getByText("Game data was updated. Reload the page.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });
});
