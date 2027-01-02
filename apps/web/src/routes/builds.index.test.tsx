// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  staticBuilderDataSource,
  type BuilderDataSource,
  type BuilderSnapshot,
} from "@tarkov/data";
import { readSavedBuild, readSavedBuilds } from "../features/builds/saved-builds.js";
import { capturedBuilderData } from "../test/captured-data.js";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../test/m4a1-24.js";
import { renderRoute } from "../test/render-route.js";
import { saveTestBuild, setTestProfile } from "../test/saved-build.js";

/* The player's builds and the gun picker, through the real `/builds` route, on the captured
 * M4A1, PM and Gold TT. */

let snapshot: BuilderSnapshot;
let builderData: BuilderDataSource;
beforeAll(async () => {
  const captured = await capturedBuilderData();
  snapshot = captured.snapshot;
  builderData = staticBuilderDataSource(snapshot, captured.prices);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

async function open(source = builderData) {
  const view = await renderRoute("/builds", { builderData: source });
  await screen.findByRole("heading", { level: 2, name: "Start a new one" });
  return { user: userEvent.setup(), ...view };
}
const card = (name: string) => within(screen.getByRole("article", { name }));
const cardNames = () => screen.queryAllByRole("article").map((el) => el.getAttribute("aria-label"));
const guns = () =>
  within(screen.getByRole("list", { name: "Guns" }))
    .getAllByRole("button")
    .map((b) => b.textContent);
/** The price table with no price for the first of `ids` a trader sells for cash. */
function withoutPrice(
  captured: Awaited<ReturnType<typeof capturedBuilderData>>,
  ids: readonly string[],
) {
  const cashKeys = (id: string) =>
    captured.snapshot.offers[id]!.flatMap((o) => (o.kind === "cash" ? [o.priceKey] : []));
  const id = ids.find((i) => cashKeys(i).length > 0)!;
  const { items, trader } = captured.prices.prices;
  const unknown = Object.fromEntries(cashKeys(id).map((key) => [key, null]));
  const table = {
    items: { ...items, [id]: [null, null, null] as const },
    trader: { ...trader, ...unknown },
  };
  return { id, table };
}
const kind = (name: string) => screen.getByRole("button", { name });

describe("your builds", () => {
  it("lists them last changed first, each with its figures, price and first problem", async () => {
    setTestProfile(LL2_PROFILE);
    const stock = snapshot.presets[M4A1]!.find((p) => p.isDefault)!;
    saveTestBuild({ weaponId: M4A1, attachments: M4A1_24, name: "Night M4" }, "a", 1);
    saveTestBuild({ weaponId: M4A1, attachments: stock.attachments }, "b", 2);
    saveTestBuild({ weaponId: "gone", name: "Old gun" }, "c", 3);
    localStorage.setItem("tg:build:d", "{not json");
    await open();

    expect(cardNames()).toEqual(["Old gun", "M4A1 build", "Night M4"]);
    const night = card("Night M4");
    expect(night.getByRole("link", { name: "Night M4" })).toHaveAttribute("href", "/builds/a");
    expect(night.getByText("5.56x45")).toBeInTheDocument();
    expect(night.getByText("69.2 ergo, 68.8 recoil")).toBeInTheDocument();
    // "+": the price leaves out the magazine the line under it names.
    expect(await night.findByText(/^₽[\d,]+\+$/)).toBeInTheDocument();
    expect(night.getByText("PMAG D60 needs Mechanic LL4, and you have LL2.")).toBeInTheDocument();
    expect(card("M4A1 build").getByText("Stock gun, not modded yet")).toBeInTheDocument();
    expect(
      card("Old gun").getByText("This build's gun is no longer in the game."),
    ).toBeInTheDocument();
    expect(card("Old gun").getAllByRole("button")).toHaveLength(1);
    expect(screen.getByText(/^One more build is stored here/)).toBeInTheDocument();
  });

  it("names the part nobody has a price for", async () => {
    const captured = await capturedBuilderData();
    const { table, id } = withoutPrice(captured, Object.values(M4A1_24));
    saveTestBuild({ weaponId: M4A1, attachments: M4A1_24 });
    await open(staticBuilderDataSource(snapshot, { ...captured.prices, prices: table }));
    const { shortName } = snapshot.parts.find((p) => p.id === id)!;
    expect(await card("M4A1 build").findByText(`No price for ${shortName}`)).toBeInTheDocument();
  });

  it("renames one in place, without moving it", async () => {
    saveTestBuild({ weaponId: M4A1, name: "First", locked: ["mod_stock"] }, "a", 1);
    saveTestBuild({ weaponId: M4A1, name: "Second" }, "b", 2);
    const { user } = await open();
    await user.click(screen.getByRole("button", { name: "Rename First" }));
    const field = screen.getByRole("textbox", { name: "Build name" });
    expect(field).toHaveFocus();
    await user.keyboard("Renamed{Enter}");
    expect(cardNames()).toEqual(["Second", "Renamed"]);
    expect(screen.getByRole("button", { name: "Rename Renamed" })).toHaveFocus();
    expect(readSavedBuild("a")).toMatchObject({ updatedAt: 1, build: { name: "Renamed" } });

    await user.click(screen.getByRole("button", { name: "Rename Renamed" }));
    await user.keyboard("Not this{Escape}");
    expect(cardNames()).toEqual(["Second", "Renamed"]);
  });

  it("duplicates one without what is ticked off as bought", async () => {
    const bought = { weaponId: M4A1, presetId: null, gun: true, parts: {} };
    const locked = Object.keys(M4A1_24).slice(0, 1);
    saveTestBuild({ weaponId: M4A1, attachments: M4A1_24, name: "Night M4", bought, locked }, "a");
    const { user } = await open();
    await user.click(screen.getByRole("button", { name: "Duplicate Night M4" }));
    expect(cardNames()).toEqual(["Night M4 copy", "Night M4"]);
    const copy = readSavedBuilds().builds[0]!;
    expect(copy).toMatchObject({ build: { attachments: M4A1_24 }, locked, bought: null });
  });

  it("deletes one, and brings it back as it was", async () => {
    saveTestBuild({ weaponId: M4A1, attachments: M4A1_24, name: "Night M4" }, "a");
    const before = localStorage.getItem("tg:build:a");
    const { user } = await open();
    await user.click(screen.getByRole("button", { name: "Delete Night M4" }));
    expect(localStorage.getItem("tg:build:a")).toBeNull();
    expect(screen.getByText("Deleted Night M4")).toBeInTheDocument();
    const undo = screen.getByRole("button", { name: "Undo" });
    expect(undo).toHaveFocus();
    await user.click(undo);
    expect(localStorage.getItem("tg:build:a")).toBe(before);
    expect(screen.getByRole("link", { name: "Night M4" })).toHaveFocus();
  });
});

describe("comparing", () => {
  it("is one link away", async () => {
    await open();
    expect(screen.getByRole("link", { name: "Compare two builds" })).toHaveAttribute(
      "href",
      "/builder/compare",
    );
  });
});

describe("starting a new build", () => {
  it("opens the picked gun as it is sold, saved as a build", async () => {
    const { user, router } = await open();
    expect(screen.getByText(/^None yet\. Pick a gun below/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^M4A1/ }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/builds\/\w+$/));
    const [build] = readSavedBuilds().builds;
    const stock = snapshot.presets[M4A1]!.find((p) => p.isDefault)!;
    expect(build!.build).toMatchObject({ weaponId: M4A1, attachments: stock.attachments });
    expect(
      await screen.findByRole("heading", { level: 1, name: "M4A1 build" }),
    ).toBeInTheDocument();
  });

  it("starts one build however often a gun is pressed", async () => {
    await open();
    const gun = screen.getByRole("button", { name: /^M4A1/ });
    // Both before the editor takes the page's place.
    fireEvent.click(gun);
    fireEvent.click(gun);
    expect(readSavedBuilds().builds).toHaveLength(1);
  });

  it("filters by kind, and searches every gun by name or caliber", async () => {
    const { user } = await open();
    expect(kind("Assault rifles")).toHaveAttribute("aria-pressed", "true");
    expect(guns()).toEqual([expect.stringMatching(/^M4A15\.56x45[\d.]+ ergo, [\d.]+ recoil/)]);
    // There is no filter for a kind with no guns.
    expect(screen.queryByRole("button", { name: "Shotguns" })).not.toBeInTheDocument();
    await user.click(kind("Pistols"));
    expect(guns()).toHaveLength(2);
    expect(screen.getByText("2 pistols")).toBeInTheDocument();

    const search = screen.getByRole("searchbox", { name: "Search guns or calibers" });
    await user.type(search, "m4 5.56");
    expect(guns()).toHaveLength(1);
    expect(screen.getByText("1 gun matches “m4 5.56”")).toBeInTheDocument();
    expect(kind("All")).toHaveAttribute("aria-pressed", "true");
    await user.clear(search);
    await user.type(search, "zzz");
    expect(screen.getByText("No gun matches “zzz”")).toBeInTheDocument();
    await user.click(kind("Pistols"));
    expect(search).toHaveValue("");
    expect(guns()).toHaveLength(2);
  });

  it("says what a gun needs when the player can't buy it", async () => {
    const traders = Object.fromEntries(Object.keys(LL2_PROFILE.traders).map((t) => [t, 1]));
    setTestProfile({ ...LL2_PROFILE, level: 1, flea: false, traders });
    await open();
    await waitFor(() => expect(guns()[0]).toMatch(/Needs \w+ LL\d$/));
  });

  it("shows the first eighteen of a long list until asked for the rest", async () => {
    const m4 = snapshot.weapons.find((w) => w.id === M4A1)!;
    const more = Array.from({ length: 19 }, (_, i) => ({
      ...m4,
      id: `copy-${i}`,
      shortName: `Gun ${i + 1}`,
    }));
    const { prices } = await capturedBuilderData();
    const asM4 = <T,>(byId: Readonly<Record<string, T>>) => ({
      ...byId,
      ...Object.fromEntries(more.map(({ id }) => [id, byId[M4A1]!])),
    });
    const withMore = {
      ...snapshot,
      weapons: [...snapshot.weapons, ...more],
      slots: asM4(snapshot.slots),
      offers: asM4(snapshot.offers),
    };
    const { user } = await open(staticBuilderDataSource(withMore, prices));
    expect(guns()).toHaveLength(18);
    expect(guns()[1]).toMatch(/^Gun 2/);
    await user.click(screen.getByRole("button", { name: "Show the other 2" }));
    expect(guns()).toHaveLength(20);
    // Without a preset it is the bare gun.
    expect(guns()[0]).toMatch(/^Gun 1/);
  });

  it("says when the browser refuses to store the build", async () => {
    const { user, router } = await open();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    await user.click(screen.getByRole("button", { name: /^M4A1/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("didn't let us save the build");
    expect(router.state.location.pathname).toBe("/builds");
  });

  it("offers a retry when the game data doesn't load", async () => {
    await renderRoute("/builds", {
      builderData: { ...builderData, snapshot: () => Promise.reject(new Error("down")) },
    });
    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});
