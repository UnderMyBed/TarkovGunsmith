// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  SnapshotVersionError,
  staticBuilderDataSource,
  type BuilderDataSource,
} from "@tarkov/data";
import { readSavedBuilds } from "../features/builds/saved-builds.js";
import { statOf } from "../test/build-page.js";
import { capturedBuilderData } from "../test/captured-data.js";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../test/m4a1-24.js";
import { renderRoute } from "../test/render-route.js";
import { setTestProfile } from "../test/saved-build.js";

/* A shared build, through the real `/builder/:id` route. `useLoadBuild` reads builds-api through
 * the global `fetch`, so that is what these tests answer. */

let builderData: BuilderDataSource;
beforeAll(async () => {
  const { snapshot, prices } = await capturedBuilderData();
  builderData = staticBuilderDataSource(snapshot, prices);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

const ID = "abcdefgh"; // 8 characters from the builds-api id alphabet.
const SHARED = {
  version: 6,
  weaponId: M4A1,
  attachments: M4A1_24,
  orphaned: [],
  createdAt: "2026-12-30T00:00:00.000Z",
  name: "Night M4",
  description: "Quiet, for night raids.",
};

/** Opens the link, answered with `body`, or by `answer` when it is a function. */
async function open(
  body: Record<string, unknown> | (() => Promise<Response>),
  source: BuilderDataSource = builderData,
) {
  const answer =
    typeof body === "function"
      ? body
      : () => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
  const fetchMock = vi.fn(answer);
  vi.stubGlobal("fetch", fetchMock);
  const view = await renderRoute(`/builder/${ID}`, { builderData: source });
  return { fetchMock, user: userEvent.setup(), ...view };
}
const heading = (name: string) => screen.findByRole("heading", { level: 1, name });
const parts = () => within(screen.getByRole("region", { name: "All parts" }));
const partNamed = (name: string) =>
  parts()
    .getAllByRole("listitem")
    .find((li) => within(li).queryByText(name) !== null);

describe("a shared build", () => {
  it("shows the gun, its stats and every part, with nothing to edit", async () => {
    await open(SHARED);
    expect(await heading("Night M4")).toBeInTheDocument();
    expect(await screen.findByText("Shared build, 24 parts")).toBeInTheDocument();
    expect(screen.getByText("Quiet, for night raids.")).toBeInTheDocument();
    expect(statOf("Ergonomics")).toHaveTextContent("69.2");
    expect(parts().getAllByRole("listitem")).toHaveLength(24);
    expect(partNamed("PK-06")).toHaveTextContent(/, ₽/);
    expect(parts().queryAllByRole("button")).toEqual([]);
    expect(screen.getByTitle(/It shows \d+ of its 24 parts\./)).toBeInTheDocument();
    // Looking at a build stores nothing.
    expect(localStorage).toHaveLength(0);
  });

  it("counts everything as unlocked with no profile, and leads to setting one", async () => {
    await open(SHARED);
    await heading("Night M4");
    expect(
      await screen.findByText(/^Prices are the cheapest with everything unlocked\./),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Problems with this build" })).toBeNull();
    expect(screen.getByRole("link", { name: "Set my level" })).toHaveAttribute("href", "/profile");
  });

  it("marks what the reader can't buy, whatever the author could", async () => {
    setTestProfile(LL2_PROFILE);
    const traders = Object.fromEntries(Object.keys(LL2_PROFILE.traders).map((t) => [t, 4]));
    await open({ ...SHARED, profileSnapshot: { ...LL2_PROFILE, level: 60, traders } });
    expect(await screen.findByRole("list", { name: "Problems with this build" })).toHaveTextContent(
      "PMAG D60 needs Mechanic LL4, and you have LL2.",
    );
    expect(partNamed("PMAG D60")).toHaveTextContent("Needs Mechanic LL4");
    expect(
      screen.getByText(/^Prices are the cheapest you can get at level 26/),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Set my level" })).not.toBeInTheDocument();
  });

  it("goes by the author's profile when the reader has none, without calling it theirs", async () => {
    await open({ ...SHARED, profileSnapshot: LL2_PROFILE });
    const problems = await screen.findByRole("list", { name: "Problems with this build" });
    expect(problems).toHaveTextContent(/^PMAG D60 needs Mechanic LL4\.$/);
    expect(
      screen.getByText(/at level 26, traders LL2, as the author had when sharing\./),
    ).toBeInTheDocument();
  });

  it("doesn't state a level the author's old link never had, or lock the flea by it", async () => {
    await open({ ...SHARED, profileSnapshot: { ...LL2_PROFILE, level: 1, flea: true } });
    const problems = await screen.findByRole("list", { name: "Problems with this build" });
    expect(problems).toHaveTextContent(/^PMAG D60 needs Mechanic LL4\.$/);
    expect(
      screen.getByText(/cheapest at traders LL2, as the author had when sharing\./),
    ).toBeInTheDocument();
  });

  it("saves one copy however often it is pressed", async () => {
    await open(SHARED);
    const save = await screen.findByRole("button", { name: "Save a copy to edit" });
    // Both before the editor takes the page's place.
    fireEvent.click(save);
    fireEvent.click(save);
    expect(readSavedBuilds().builds).toHaveLength(1);
  });

  it("saves a copy to edit, and leaves the shared one alone", async () => {
    const { user, router, fetchMock } = await open(SHARED);
    await user.click(await screen.findByRole("button", { name: "Save a copy to edit" }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/builds\/\w+$/));
    expect(await heading("Night M4")).toBeInTheDocument();
    expect(readSavedBuilds().builds.map((b) => b.build)).toMatchObject([
      { name: "Night M4", description: "Quiet, for night raids.", attachments: M4A1_24 },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("says when the browser refuses the copy", async () => {
    const { user } = await open(SHARED);
    const save = await screen.findByRole("button", { name: "Save a copy to edit" });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    await user.click(save);
    expect(screen.getByRole("alert")).toHaveTextContent("didn't let us save a copy");
  });

  it("copies its own address, or shows it when the clipboard refuses", async () => {
    const { user } = await open(SHARED);
    const copy = await screen.findByRole("button", { name: "Copy link" });
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValue(new Error("no"));
    Object.defineProperty(window.navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    await user.click(copy);
    expect(await screen.findByText("Link copied")).toBeInTheDocument();
    await user.click(copy);
    expect(await screen.findByText(window.location.origin + "/")).toBeInTheDocument();
  });

  it("names the parts that no longer fit, and the gun when it is gone", async () => {
    await open({ ...SHARED, attachments: { ...M4A1_24, mod_nowhere: "no-such-part" } });
    expect(
      await screen.findByText("A part of this build is no longer in the game."),
    ).toBeInTheDocument();
    expect(parts().getAllByRole("listitem")).toHaveLength(24);
    cleanup();

    await open({ ...SHARED, weaponId: "no-such-gun" });
    expect(
      await screen.findByText("This build's gun is no longer in the game."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save a copy to edit" })).not.toBeInTheDocument();
  });

  it("opens a build from the first version of the site, which had no slots", async () => {
    const createdAt = SHARED.createdAt;
    const modIds = [M4A1_24["mod_pistol_grip"]!];
    await open({ version: 1, weaponId: M4A1, modIds, createdAt });
    expect(await screen.findByText("Shared build, 1 part")).toBeInTheDocument();
    expect(await heading("M4A1 build")).toBeInTheDocument();
    expect(partNamed("GRAL-S")).toBeDefined();
  });
});

describe("a link that doesn't open", () => {
  it("waits, saying so", async () => {
    await open(() => new Promise(() => {}));
    expect(await screen.findByRole("status", { busy: true })).toBeInTheDocument();
  });

  it("isn't asked for when it can't be a build", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await renderRoute("/builder/not-a-valid-id");
    expect(await heading("This isn’t a build link")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says which of the ways it failed", async () => {
    await open(() => Promise.resolve(new Response(null, { status: 404 })));
    expect(await heading("Build not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to your builds" })).toHaveAttribute(
      "href",
      "/builds",
    );
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    cleanup();

    await open({ version: 99 });
    expect(await heading("This build can’t be read")).toBeInTheDocument();
    cleanup();

    const { fetchMock, user } = await open(() => Promise.reject(new Error("network down")));
    expect(await heading("The build didn’t load")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("asks for a reload when the game data is from another deploy, without a loop", async () => {
    let calls = 0;
    await open(SHARED, {
      ...builderData,
      snapshot: () => {
        calls++;
        return Promise.reject(new SnapshotVersionError(0));
      },
    });
    await act(() => new Promise((r) => setTimeout(r, 500)));
    expect(calls).toBeLessThanOrEqual(2);
    expect(screen.getByText("Game data was updated. Reload the page.")).toBeInTheDocument();
  });
});
