// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DEFAULT_PROFILE } from "@tarkov/data";
import { renderRoute } from "../test/render-route.js";
import { saveTestBuild } from "../test/saved-build.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

/* A comparison opened from its link. `useLoadPair` asks the builds-api through the global `fetch`,
 * so these tests stub that. */

const VALID_ID = "abcdefgh"; // 8 chars from the builds-api id alphabet (pairsApi.ts's regex).

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const leftBuild = {
  version: 6 as const,
  weaponId: "w-m4a1",
  attachments: { mod_muzzle: "mod-muzzle" },
  orphaned: [],
  createdAt: new Date().toISOString(),
};

const card = (which: "Left" | "Right") =>
  within(screen.getByRole("region", { name: `${which} build` }));

/** Opens the link of a comparison stored as `pair`. */
async function openPair(pair: object) {
  const stored = { v: 1, createdAt: new Date().toISOString(), left: null, right: null, ...pair };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(stored)));
  const rendered = await renderRoute(`/builder/compare/${VALID_ID}`);
  await screen.findByRole("region", { name: "Left build" });
  return { user: userEvent.setup(), ...rendered };
}

describe("/builder/compare/$pairId", () => {
  it("says it is loading, and doesn't offer to pick builds meanwhile", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );
    await renderRoute(`/builder/compare/${VALID_ID}`);
    expect(await screen.findByRole("status", { busy: true })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Pick a build" })).not.toBeInTheDocument();
  });

  it("refuses an id that can't be one without asking for it", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await renderRoute("/builder/compare/not-a-valid-id");
    expect(await screen.findByText("This link isn’t right")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says when there is none, with a way to compare builds of your own", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    await renderRoute(`/builder/compare/${VALID_ID}`);
    expect(await screen.findByText("This comparison doesn’t exist")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Compare builds of yours" })).toHaveAttribute(
      "href",
      "/builder/compare",
    );
  });

  it("tries again when it couldn't be reached", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("network down"));
    vi.stubGlobal("fetch", fetchMock);
    await renderRoute(`/builder/compare/${VALID_ID}`);
    expect(await screen.findByText("The comparison didn’t load")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("shows both builds under its name and notes, against the author's profile", async () => {
    await openPair({
      name: "Budget or not",
      description: "Same grip",
      left: { ...leftBuild, name: "Cheap" },
      right: { ...leftBuild, name: "Dear", attachments: {} },
      leftProfile: DEFAULT_PROFILE,
    });
    expect(screen.getByRole("heading", { level: 1, name: "Budget or not" })).toBeInTheDocument();
    expect(screen.getByText("Same grip")).toBeInTheDocument();
    expect(card("Left").getByRole("heading", { name: "Cheap" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "1 part differs" })).toBeInTheDocument();
    expect(screen.getByText(/as the author had when sharing/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Share" })).not.toBeInTheDocument();
  });

  it("carries on as the player's own comparison once another build is picked", async () => {
    saveTestBuild({ weaponId: "w-m4a1", name: "Mine" });
    const { user, router } = await openPair({ left: { ...leftBuild, name: "Cheap" } });
    const yours = await screen.findByRole("list", { name: "Your builds" });
    await user.click(within(yours).getByRole("button", { name: /^Mine/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/builder/compare"));
    expect(await screen.findByRole("region", { name: "Stats" })).toBeInTheDocument();
    expect(card("Left").getByRole("heading", { name: "Cheap" })).toBeInTheDocument();
    expect(card("Right").getByRole("heading", { name: "Mine" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Share" })).toBeInTheDocument();
  });

  it("opens one saved with both sides empty", async () => {
    await openPair({ name: "Blank" });
    expect(screen.getByRole("heading", { level: 1, name: "Blank" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Pick a build" })).toBeInTheDocument();
  });

  it("reads builds of the first two versions, and names a part it can't place", async () => {
    await openPair({
      left: {
        version: 1,
        weaponId: "w-m4a1",
        modIds: ["mod-muzzle", "mod-vanished"],
        createdAt: new Date().toISOString(),
      },
      right: {
        version: 2,
        weaponId: "w-m4a1",
        attachments: { mod_muzzle: "mod-muzzle", mod_stock: "mod-stock" },
        orphaned: [],
        createdAt: new Date().toISOString(),
      },
    });
    expect(card("Left").getByText("1 part")).toBeInTheDocument();
    expect(
      card("Left").getByText(/is no longer in the game|doesn't fit the gun/),
    ).toBeInTheDocument();
    expect(card("Right").getByText("2 parts")).toBeInTheDocument();
  });
});
