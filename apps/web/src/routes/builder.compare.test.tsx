// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DEFAULT_PROFILE, toBuildPayload } from "@tarkov/data";
import { writeSides, type CompareSide } from "../features/builder/compare/compare-sides.js";
import { readSavedBuilds } from "../features/builds/saved-builds.js";
import { renderRoute } from "../test/render-route.js";
import { saveTestBuild, setTestProfile } from "../test/saved-build.js";

/* Two builds side by side, through the real `/builder/compare` route. What it says about them is
 * `compare-figures.test.ts`'s. */

const GUN = "w-m4a1";
const PARTS = { mod_muzzle: "mod-muzzle", mod_stock: "mod-stock" };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

const other = (name: string, attachments: Record<string, string> = {}): CompareSide => ({
  build: toBuildPayload({ weaponId: GUN, attachments, orphaned: [] }, { name }),
});
const card = (which: "Left" | "Right") =>
  within(screen.getByRole("region", { name: `${which} build` }));

/** Compare open on a saved build called Mine, and `right`. */
async function open(right: CompareSide | null) {
  saveTestBuild({ weaponId: GUN, attachments: PARTS, name: "Mine" });
  writeSides({ left: { saved: "mine" }, right });
  const user = userEvent.setup();
  const rendered = await renderRoute("/builder/compare");
  await screen.findByRole("region", { name: "Left build" });
  return { user, ...rendered };
}

describe("/builder/compare", () => {
  it("asks for a build when it has none, and points to where they are made", async () => {
    await renderRoute("/builder/compare");
    expect(await screen.findByRole("region", { name: "Pick a build" })).toBeInTheDocument();
    expect(screen.getByText(/You have none yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start one" })).toHaveAttribute("href", "/builds");
    expect(screen.queryByRole("button", { name: "Share" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Stats" })).not.toBeInTheDocument();
  });

  it("offers the player's other builds and the gun's presets, and keeps what was picked", async () => {
    saveTestBuild({ weaponId: GUN, name: "Second" }, "second", 2);
    const { user } = await open(null);
    const picker = within(screen.getByRole("region", { name: "Compare Mine with" }));
    const yours = within(picker.getByRole("list", { name: "Your builds" }));
    expect(yours.getAllByRole("button")).toHaveLength(1);
    expect(picker.getByRole("list", { name: "Presets" })).toBeInTheDocument();

    await user.click(yours.getByRole("button", { name: /^Second/ }));
    expect(screen.getByRole("region", { name: "Stats" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "2 parts differ" })).toBeInTheDocument();
    expect(card("Right").getByRole("button", { name: "Change Second" })).toHaveFocus();

    cleanup();
    await renderRoute("/builder/compare");
    expect(await screen.findByRole("heading", { name: "Second" })).toBeInTheDocument();
  });

  it("moves the focus to the picker for Change, and back on Cancel", async () => {
    const { user } = await open(other("Auto build"));
    await user.click(card("Left").getByRole("button", { name: "Change Mine" }));
    expect(screen.getByRole("heading", { name: "Change Mine" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("heading", { name: "Change Mine" })).not.toBeInTheDocument();
    expect(card("Left").getByRole("button", { name: "Change Mine" })).toHaveFocus();
  });

  it("opens a build of yours as it is, and saves any other as one new build", async () => {
    const { router } = await open(other("Auto build", { mod_muzzle: "mod-muzzle" }));
    expect(card("Left").getByRole("link", { name: "Use Mine" })).toHaveAttribute(
      "href",
      "/builds/mine",
    );
    const use = card("Right").getByRole("button", { name: "Use Auto build" });
    // Two presses before the page has moved on.
    fireEvent.click(use);
    fireEvent.click(use);
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/builds\//));
    const saved = readSavedBuilds().builds;
    expect(saved).toHaveLength(2);
    const made = saved.find((b) => b.id !== "mine")!;
    expect(router.state.location.pathname).toBe(`/builds/${made.id}`);
    expect(made.build).toMatchObject({
      name: "Auto build",
      attachments: { mod_muzzle: "mod-muzzle" },
    });
  });

  it("says so when the browser won't save the build", async () => {
    const { user, router } = await open(other("Auto build"));
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    await user.click(card("Right").getByRole("button", { name: "Use Auto build" }));
    expect(screen.getByRole("alert")).toHaveTextContent("didn't let us save the build");
    expect(router.state.location.pathname).toBe("/builder/compare");
  });

  it("still shows a build whose gun is gone, with nothing to set against it", async () => {
    await open({
      build: toBuildPayload({ weaponId: "gone", attachments: {}, orphaned: [] }, { name: "Old" }),
    });
    expect(card("Right").getByText("Its gun is no longer in the game.")).toBeInTheDocument();
    expect(card("Right").queryByRole("button", { name: "Use Old" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Stats" })).not.toBeInTheDocument();
  });

  it("asks again for a saved build that has been deleted", async () => {
    writeSides({ left: other("Auto build"), right: { saved: "deleted" } });
    await renderRoute("/builder/compare");
    expect(
      await screen.findByRole("region", { name: "Compare Auto build with" }),
    ).toBeInTheDocument();
  });
});

describe("/builder/compare with a shared build", () => {
  const paste = async (text: string) => {
    const opened = await open(null);
    await opened.user.type(screen.getByLabelText("A build someone shared"), text);
    await opened.user.click(screen.getByRole("button", { name: "Open" }));
    return opened;
  };

  it("adds it by its link", async () => {
    const { build } = other("Theirs") as { build: object };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(build)));
    await paste("https://example.com/builder/abcd2345");
    expect(await screen.findByRole("heading", { name: "Theirs" })).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith("/api/builds/abcd2345");
  });

  it("asks for nothing when it isn't a link to one, and says when there is no build", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const { user } = await paste("hello");
    expect(screen.getByRole("alert")).toHaveTextContent("isn’t a shared build’s link");
    expect(fetchMock).not.toHaveBeenCalled();

    const input = screen.getByLabelText("A build someone shared");
    await user.clear(input);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.type(input, "abcd2345{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("There is no build at that link.");
  });
});

describe("/builder/compare sharing", () => {
  const share = async () => {
    const opened = await open(other("Auto build"));
    await opened.user.click(screen.getByRole("button", { name: "Share" }));
    return { ...opened, dialog: within(screen.getByRole("dialog")) };
  };
  const sent = (fetchMock: ReturnType<typeof vi.fn>, call = 0) =>
    JSON.parse((fetchMock.mock.calls[call] as [string, RequestInit])[1].body as string) as Record<
      string,
      Record<string, unknown> | undefined
    >;
  const created = () => Response.json({ id: "abcdefgh", url: "x" }, { status: 201 });

  it("sends both builds, and the player's profile only when asked", async () => {
    setTestProfile(DEFAULT_PROFILE);
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(created()));
    vi.stubGlobal("fetch", fetchMock);
    const { user, dialog } = await share();
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(dialog.getByRole("button", { name: "Copy link" }));
    expect(await dialog.findByRole("textbox")).toHaveValue(
      `${window.location.origin}/builder/compare/abcdefgh`,
    );
    expect(sent(fetchMock)).toMatchObject({
      v: 1,
      left: { name: "Mine" },
      right: { name: "Auto build" },
    });
    expect(sent(fetchMock)).not.toHaveProperty("leftProfile");

    await user.click(dialog.getByRole("checkbox"));
    await user.click(dialog.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(sent(fetchMock, 1).leftProfile).toMatchObject({ level: DEFAULT_PROFILE.level });
  });

  it("leaves out the profile someone attached to a build of theirs", async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(created()));
    vi.stubGlobal("fetch", fetchMock);
    const theirs = toBuildPayload(
      { weaponId: GUN, attachments: {}, orphaned: [] },
      { name: "Theirs", profile: DEFAULT_PROFILE },
    );
    const { user } = await open({ build: theirs });
    await user.click(screen.getByRole("button", { name: "Share" }));
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    await screen.findByRole("textbox");
    expect(sent(fetchMock).right).not.toHaveProperty("profileSnapshot");
  });

  it("says when no more links can be made today, and lets the player try again", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 429 })));
    const { user, dialog } = await share();
    await user.click(dialog.getByRole("button", { name: "Copy link" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Try again tomorrow.");
    expect(dialog.getByRole("button", { name: "Copy link" })).toBeEnabled();
  });
});
