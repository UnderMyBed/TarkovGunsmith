// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { cardFor, fittedParts, optionFor, statOf } from "../test/build-page.js";
import { renderRoute } from "../test/render-route.js";
import { createTestClient } from "../test/test-client.js";
import { createTestBuilderData } from "../test/test-builder-data.js";
import { SnapshotVersionError, type BuilderDataSource } from "@tarkov/data";
import { DRAFT_KEY } from "../features/builder/build-draft.js";
import { pickWeapon, weaponCombobox } from "../test/pick-weapon.js";

/** The route fixtures' one weapon, as the picker names it. */
const M4A1_NAME = "Colt M4A1 5.56x45 assault rifle";

// `BuilderPage` was 512 lines / 12 useState / 45 hook calls in one function body, and these
// tests were written as the behaviour net that made decomposing it safe.
// These tests drive it through the REAL `/builder` route (real router, real fetchers,
// real Zod schemas) rather than importing `BuilderPage` directly, so `useNavigate` /
// `Route.useSearch` work exactly as they do in production.

// The behaviour these tests protect is gating on DEFAULT_PROFILE, which is progression mode: a
// visitor who chose progression without changing the profile. A first visit is theorycraft;
// `/builder on a first visit` below covers that.
beforeEach(() => localStorage.setItem("tg:builder-mode", "progression"));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // The page keeps its build in localStorage: each test starts without one.
  localStorage.clear();
});

const presetSelect = () => screen.getByRole<HTMLSelectElement>("combobox", { name: "Preset" });
const selectedPreset = () => presetSelect().selectedOptions[0]?.textContent ?? "";
const presetOption = (name: RegExp) =>
  within(presetSelect()).getByRole<HTMLOptionElement>("option", { name });

/**
 * Pick the fixture M4A1 (which starts from its default preset: the muzzle and the stock), then
 * clear it with the Empty preset.
 */
async function selectFixtureWeapon(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByText("1 weapons available on your profile");
  await pickWeapon(user);
  // The parts only appear once useWeaponTree resolves.
  await waitFor(() => expect(fittedParts()).toHaveLength(2));
  await user.selectOptions(presetSelect(), presetOption(/^Empty/));
  await waitFor(() => expect(fittedParts()).toHaveLength(0));
}

describe("/builder", () => {
  it("starts a picked weapon from its default preset", async () => {
    const user = userEvent.setup();
    await renderRoute("/builder");
    await screen.findByText("1 weapons available on your profile");
    await pickWeapon(user);

    await waitFor(() => expect(fittedParts()).toHaveLength(2));
    expect(selectedPreset()).toMatch(/^M4A1 Default \(default\)/);
    // Progression mode: the other preset says what it needs.
    expect(presetOption(/^M4A1 Stock/)).toHaveTextContent("Locked · Mechanic LL2");
  });

  it("lists the fixture weapon as available, then loads its slot tree + stock spec on selection", async () => {
    const user = userEvent.setup();
    await renderRoute("/builder");

    // DEFAULT_PROFILE is all-LL1/no-flea. The bare M4A1 needs Mechanic LL3, but its default
    // preset is Prapor LL1, so it shows up under progression's "available on your profile".
    await waitFor(() =>
      expect(screen.getByText("1 weapons available on your profile")).toBeInTheDocument(),
    );

    await selectFixtureWeapon(user);

    // Both fixture slots resolved from the weapon's raw `properties.slots`, both open.
    expect(screen.getByRole("button", { name: /^Add muzzle/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Add stock/ })).toBeInTheDocument();
    // The bare gun item's own stats, as upstream publishes them, not an assembled weapon's:
    // #213 shipped from a fixture that gave the receiver 3.4 kg and 47 ergonomics.
    expect(statOf("Ergonomics")).toHaveTextContent(/^48$/);
    expect(statOf("Vert. recoil")).toHaveTextContent(/^119$/);
    expect(statOf("Horiz. recoil")).toHaveTextContent(/^342$/);
    expect(statOf("Weight, kg")).toHaveTextContent(/^0\.75$/);
  });

  it("fits a part that can be bought, and says what a locked one needs", async () => {
    const user = userEvent.setup();
    await renderRoute("/builder");
    await selectFixtureWeapon(user);

    // DEFAULT_PROFILE's traders are all LL1 and its flea is off: the MOE stock needs
    // Peacekeeper LL3, the A2 flash hider Mechanic LL1.
    await user.click(cardFor("Add stock"));
    expect(optionFor(/MOE Carbine stock \(FDE\)/)).toHaveTextContent("Peacekeeper LL3");

    await user.click(cardFor("Add muzzle"));
    const muzzle = optionFor(/Colt USGI A2/);
    expect(muzzle).toHaveTextContent("Mechanic LL1");
    await user.click(within(muzzle).getByRole("button", { name: /^Fit / }));
    expect(fittedParts()).toHaveLength(1);
    expect(optionFor(/Colt USGI A2/)).toHaveTextContent("Fitted");
  });

  it("shares the build from the dialog: nothing is sent before Copy link, and a change after it drops the link", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "abcdefgh", url: "ignored" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await renderRoute("/builder");
    await selectFixtureWeapon(user);

    await user.click(screen.getByRole("button", { name: "Share" }));
    const dialog = screen.getByRole("dialog", { name: "Share this build" });
    await user.type(within(dialog).getByLabelText("Notes"), "For night raids");
    await user.click(within(dialog).getByRole("checkbox", { name: /^Attach my progression/ }));
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Copy link" }));

    expect(await within(dialog).findByLabelText("Link copied")).toHaveValue(
      `${window.location.origin}/builder/abcdefgh`,
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/builds",
      expect.objectContaining({ method: "POST" }),
    );
    const sent = JSON.parse(
      (fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string,
    ) as object;
    expect(sent).toMatchObject({
      description: "For night raids",
      profileSnapshot: { flea: false },
    });
    // Assert on the mock we created, not on navigator.clipboard.writeText — reading the
    // method back off the object detaches it, which `no-unbound-method` correctly flags.
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("/builder/abcdefgh"));

    await user.type(within(dialog).getByLabelText("Name"), "Night raid");
    expect(within(dialog).queryByLabelText("Link copied")).not.toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Copy link" })).toBeInTheDocument();
  });

  it("gives the link to copy by hand when the clipboard refuses, and says when it can't be made", async () => {
    const user = userEvent.setup();
    Object.defineProperty(window.navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
      configurable: true,
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValue(
        new Response(JSON.stringify({ id: "abcdefgh", url: "ignored" }), { status: 201 }),
      );
    vi.stubGlobal("fetch", fetchMock);
    await renderRoute("/builder");
    await selectFixtureWeapon(user);
    await user.click(screen.getByRole("button", { name: "Share" }));
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The link couldn't be made.");
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    expect(await screen.findByLabelText("Copy this link to share the build")).toHaveValue(
      `${window.location.origin}/builder/abcdefgh`,
    );
  });

  it("opens the optimizer once a weapon is picked, and round-trips back to the editor", async () => {
    const user = userEvent.setup();
    await renderRoute("/builder");
    await selectFixtureWeapon(user);

    await user.click(screen.getByRole("button", { name: "Optimize" }));

    // The workbench switches into optimize mode: its panel takes the swap panel's place
    // and the slot tree with pins the board's.
    expect(await screen.findByRole("complementary", { name: "Optimizer" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Build with proposed changes" })).toBeInTheDocument();
    expect(screen.getByRole("tree", { name: "Slots" })).toBeInTheDocument();
    // The board is gone while the optimizer is showing, and so is Optimize.
    expect(screen.queryByRole("region", { name: "All parts" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Optimize" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Close the optimizer" }));
    expect(await screen.findByRole("region", { name: "All parts" })).toBeInTheDocument();
    expect(screen.queryByRole("complementary", { name: "Optimizer" })).not.toBeInTheDocument();
  });

  it("opens the progression panel from the optimizer's profile, and stays in the optimizer", async () => {
    const user = userEvent.setup();
    await renderRoute("/builder");
    await selectFixtureWeapon(user);
    await user.click(screen.getByRole("button", { name: "Optimize" }));

    await user.click(
      await screen.findByRole("button", { name: /^(Edit progression|Use my progression)$/ }),
    );
    const panel = screen.getByRole("dialog", { name: "Your progression" });
    await user.click(within(panel).getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Optimizer" })).toBeInTheDocument();
  });

  it("falls back to a prompt when the optimizer is opened with no weapon selected, and returns to the editor", async () => {
    const user = userEvent.setup();
    await renderRoute("/builder?view=optimize");

    expect(await screen.findByText("Pick a weapon above to optimize.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Back to editor/ }));

    // Back in the editor view: the empty page says what to do.
    expect(await screen.findByText("No gun picked")).toBeInTheDocument();
  });

  it("opens the compare-from-build dialog and hands off to /builder/compare on confirm", async () => {
    const user = userEvent.setup();
    const { router } = await renderRoute("/builder");
    await selectFixtureWeapon(user);

    await user.click(screen.getByRole("button", { name: "Compare" }));
    const dialog = screen.getByRole("dialog", { name: "Compare this build" });

    // Default mode is "Clone current build into both sides" — confirm it.
    await user.click(within(dialog).getByRole("button", { name: "Compare" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/builder/compare"));
    expect(screen.queryByText("Compare this build")).not.toBeInTheDocument();
  });

  it("offers the Compare page but no build actions before a weapon is picked", async () => {
    await renderRoute("/builder");
    await screen.findByText("No gun picked");
    expect(screen.getByRole("link", { name: "Compare two shared builds" })).toHaveAttribute(
      "href",
      "/builder/compare",
    );
    for (const name of ["Share", "Compare", "Undo"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });

  it("surfaces a data error when the items resource fails to load", async () => {
    await renderRoute("/builder", { client: createTestClient({ errorResources: ["items"] }) });
    expect(await screen.findByText(/Failed to load data:/)).toBeInTheDocument();
  });
});

describe("/builder on a first visit", () => {
  beforeEach(() => localStorage.clear());

  it("opens in theorycraft, every gate open, with the progression prompt", async () => {
    const user = userEvent.setup();
    await renderRoute("/builder");
    await screen.findByText("1 weapons");
    expect(screen.getByText("Set your progression.")).toBeInTheDocument();
    await pickWeapon(user);
    await waitFor(() => expect(fittedParts()).toHaveLength(2));

    // The Peacekeeper LL3 stock is open in theorycraft.
    await user.click(cardFor("Stock:"));
    const stock = () => optionFor(/MOE Carbine stock \(FDE\)/);
    expect(stock()).toHaveTextContent("Peacekeeper LL3, ₽");

    await user.click(screen.getByRole("button", { name: "My progression…" }));
    const panel = screen.getByRole("dialog", { name: "Your progression" });
    await user.click(within(panel).getByRole("button", { name: "LL1" }));
    await screen.findByText("1 weapons available on your profile");
    // LL1 can't buy the stock alone; it comes with the gun.
    expect(stock()).toHaveTextContent("Comes with the gun");
  });
});

describe("/builder optimize mode, in theorycraft with a profile set", () => {
  beforeEach(() => localStorage.clear());

  it("switches straight to the stored progression from the optimizer's profile line", async () => {
    const user = userEvent.setup();
    await renderRoute("/builder");
    await screen.findByText("1 weapons");
    await pickWeapon(user);
    await waitFor(() => expect(fittedParts()).toHaveLength(2));
    // Set a profile, then go back to theorycraft: the profile is kept, set aside.
    await user.click(screen.getByRole("button", { name: "My progression…" }));
    const panel = screen.getByRole("dialog", { name: "Your progression" });
    await user.click(within(panel).getByRole("button", { name: "LL1" }));
    await user.click(within(panel).getByRole("button", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: "Theorycraft" }));

    await user.click(screen.getByRole("button", { name: "Optimize" }));
    await user.click(await screen.findByRole("button", { name: "Use my progression" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "My progression…" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(await screen.findByRole("button", { name: "Edit progression" })).toBeInTheDocument();
  });
});

describe("/builder draft", () => {
  async function pickFixture(user: ReturnType<typeof userEvent.setup>) {
    await screen.findByText("1 weapons available on your profile");
    await pickWeapon(user);
    await waitFor(() => expect(fittedParts()).toHaveLength(2));
  }

  it("restores the build after the page is opened again", async () => {
    const user = userEvent.setup();
    await renderRoute("/builder");
    await pickFixture(user);
    await user.click(screen.getByRole("button", { name: "Rename" }));
    await user.type(screen.getByLabelText("Build name"), "Night raid{Enter}");
    expect(screen.getByRole("button", { name: "Rename" })).toHaveFocus();
    cleanup();

    await renderRoute("/builder");
    expect(
      await screen.findByRole("heading", { level: 1, name: "Night raid" }),
    ).toBeInTheDocument();
    await waitFor(() => expect(weaponCombobox()).toHaveValue(M4A1_NAME));
    await waitFor(() => expect(fittedParts()).toHaveLength(2));
  });

  it("opening the page with a draft writes nothing", async () => {
    const user = userEvent.setup();
    await renderRoute("/builder");
    await pickFixture(user);
    const stored = localStorage.getItem(DRAFT_KEY);
    expect(stored).not.toBeNull();
    cleanup();

    await renderRoute("/builder");
    await waitFor(() => expect(fittedParts()).toHaveLength(2));
    expect(localStorage.getItem(DRAFT_KEY)).toBe(stored);
  });

  it("New build asks first, then discards the draft and empties the builder", async () => {
    const user = userEvent.setup();
    await renderRoute("/builder");
    expect(screen.queryByRole("button", { name: "New build" })).not.toBeInTheDocument();
    await pickFixture(user);

    await user.click(screen.getByRole("button", { name: "New build" }));
    await user.click(screen.getByRole("button", { name: "Keep this build" }));
    expect(fittedParts()).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "New build" }));
    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(await screen.findByText("No gun picked")).toBeInTheDocument();
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it("an unreadable draft gives an empty builder, warns once, and stays until an edit", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error");
    localStorage.setItem(DRAFT_KEY, "{not json");
    const user = userEvent.setup();
    await renderRoute("/builder");

    await screen.findByText("1 weapons available on your profile");
    expect(screen.getByText("No gun picked")).toBeInTheDocument();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(error).not.toHaveBeenCalled();
    expect(localStorage.getItem(DRAFT_KEY)).toBe("{not json");

    await pickFixture(user);
    expect(localStorage.getItem(DRAFT_KEY)).toContain('"weaponId":"w-m4a1"');
  });
});

describe("/builder draft when the game data fails", () => {
  const STORED = JSON.stringify({
    draft: 1,
    writtenAt: 1,
    build: {
      version: 6,
      weaponId: "w-m4a1",
      attachments: {},
      orphaned: [],
      createdAt: new Date(1).toISOString(),
      name: "Mine",
    },
  });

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

  it("shows the error once, keeps the draft, and loads it on Try again", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    localStorage.setItem(DRAFT_KEY, STORED);
    const { source, net } = await failingSource(new Error("snapshot down"));
    const user = userEvent.setup();
    await renderRoute("/builder", { builderData: source });

    await wait(500);
    expect(net.calls).toBeLessThanOrEqual(2);
    expect(screen.getByText("Game data couldn't be loaded")).toBeInTheDocument();
    expect(localStorage.getItem(DRAFT_KEY)).toBe(STORED);

    net.fail = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Mine" })).toBeInTheDocument();
    expect(localStorage.getItem(DRAFT_KEY)).toBe(STORED);
  });

  it("after a deploy, asks for a reload instead of retrying", async () => {
    localStorage.setItem(DRAFT_KEY, STORED);
    const { source, net } = await failingSource(new SnapshotVersionError(0));
    await renderRoute("/builder", { builderData: source });

    await wait(500);
    expect(net.calls).toBeLessThanOrEqual(2);
    expect(screen.getByText("Game data was updated. Reload the page.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(localStorage.getItem(DRAFT_KEY)).toBe(STORED);
  });
});
