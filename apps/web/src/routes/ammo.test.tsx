// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  SnapshotVersionError,
  staticBuilderDataSource,
  type AmmoData,
  type BuilderDataSource,
} from "@tarkov/data";
import * as evaluate from "../features/ammo/evaluate.js";
import { C12, C556, profileAt } from "../test/ammo.js";
import { capturedAmmoData, capturedBuilderData } from "../test/captured-data.js";
import { stubMatchMedia } from "../test/match-media.js";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../test/m4a1-24.js";
import { renderRoute } from "../test/render-route.js";
import { saveTestBuild, setTestProfile } from "../test/saved-build.js";

/* The page's states, and what it does with a profile and builds. How the figures come out is the
 * rules' own tests'; how it looks and works by touch and keyboard is `e2e/ammo.spec.ts`'s. */

const PM = "5448bd6b4bdc2dfc2f8b4569";
let data: AmmoData;
let sourceOf: (ammo: AmmoData) => BuilderDataSource;
beforeAll(async () => {
  const { snapshot, prices } = await capturedBuilderData();
  data = await capturedAmmoData();
  sourceOf = (ammo) => staticBuilderDataSource(snapshot, prices, ammo);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

async function open(ammo = data) {
  const { router } = await renderRoute("/ammo", { builderData: sourceOf(ammo) });
  await screen.findByRole("searchbox", { name: "Search all rounds" });
  return Object.assign(userEvent.setup(), { router });
}
const table = () => screen.getByRole("table");
const rounds = () =>
  within(table())
    .getAllByRole("rowheader")
    .map((cell) => within(cell).getByRole("button").textContent);
const best = () => screen.getByRole("button", { name: /^Best / });
const details = () => within(screen.getByRole("region", { name: "Round details" }));
const statuses = () => screen.getAllByRole("status").map((el) => el.textContent);
const caliber = () => screen.getByRole<HTMLSelectElement>("combobox", { name: "Caliber" });

describe("what it opens on", () => {
  it("is the gun of the last changed build, at class 4", async () => {
    setTestProfile(LL2_PROFILE);
    saveTestBuild({ weaponId: PM, name: "Old PM" }, "old", 1);
    saveTestBuild({ weaponId: M4A1, attachments: M4A1_24, name: "Night M4" }, "new", 2);
    await open();
    expect(screen.getByRole("button", { name: "Night M4 5.56x45" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Old PM 9x18" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("radio", { name: "Class 4" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "New" })).toBeChecked();
    expect(best()).toHaveAccessibleName(
      "Best you can buy now FMJ Peacekeeper LL2, ₽169 each 10 hits to kill",
    );
    expect(details().getByRole("heading", { name: "FMJ" })).toBeInTheDocument();
    expect(screen.queryByText(/counts as unlocked/)).not.toBeInTheDocument();
  });

  it("is 5.56x45 with no builds and no profile, and says everything counts as unlocked", async () => {
    await open();
    expect(caliber().selectedOptions[0]).toHaveTextContent("5.56x45");
    expect(screen.getByText(/counts as unlocked/)).toBeInTheDocument();
    expect(best()).toHaveAccessibleName(/^Best a trader sells M856A1 Peacekeeper LL4/);
    expect(screen.getByRole("switch", { name: "Only ones traders sell" })).toBeInTheDocument();
  });

  it("leaves out a build it can't read or whose gun isn't in the data", async () => {
    localStorage.setItem("tg:build:broken", '{"saved":9}');
    saveTestBuild({ weaponId: "gone" }, "gone", 9);
    saveTestBuild({ weaponId: PM }, "pm", 1);
    await open();
    const chips = within(screen.getByRole("group", { name: "Shooting" })).getAllByRole("button");
    expect(chips.map((chip) => chip.textContent)).toEqual(["PM 9x18"]);
  });
});

describe("a link to a caliber", () => {
  const openAt = async (path: string) => {
    const { router } = await renderRoute(path, { builderData: sourceOf(data) });
    await screen.findByRole("searchbox", { name: "Search all rounds" });
    return Object.assign(userEvent.setup(), { router });
  };

  it("shows it, over the gun of a build and what was kept", async () => {
    saveTestBuild({ weaponId: PM }, "pm");
    const user = await openAt(`/ammo?caliber=${C12}`);
    expect(caliber().selectedOptions[0]).toHaveTextContent("12 gauge");
    await user.selectOptions(caliber(), C556);
    expect(caliber()).toHaveValue(C556);
    await act(() => user.router.navigate({ to: "/profile" }));
    await act(() => user.router.navigate({ to: "/ammo", search: { caliber: C12 } }));
    await screen.findByRole("searchbox", { name: "Search all rounds" });
    expect(caliber()).toHaveValue(C12);
  });

  it("is followed while the page is open, and ends a search", async () => {
    const user = await openAt("/ammo");
    await user.type(screen.getByRole("searchbox"), "ps");
    await act(() => user.router.navigate({ to: "/ammo", search: { caliber: C12 } }));
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(caliber()).toHaveValue(C12);
  });

  it("opens as usual on a caliber it doesn't know", async () => {
    await openAt("/ammo?caliber=gone");
    expect(caliber()).toHaveValue(C556);
  });
});

describe("the answer", () => {
  it("counts a trade open now as one to buy, and starts what is better with it", async () => {
    setTestProfile(profileAt(2));
    const user = await open();
    await user.selectOptions(caliber(), "7.62x39");
    expect(best()).toHaveAccessibleName(/T-45M1 Prapor LL1/);
    expect(screen.getByRole("button", { name: /PS Prapor LL2 trade/ })).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: "Only ones I can buy" }));
    expect(rounds()).toEqual(["PS", "T-45M1", "US", "FMJ", "SP", "HP"]);
  });

  it("names a better trade when there is nothing to work toward", async () => {
    setTestProfile(profileAt(2));
    const kept = data.rounds.filter((r) => ["PS", "US"].includes(r.shortName));
    const user = await open({ ...data, rounds: kept });
    await user.selectOptions(caliber(), "7.62x39");
    expect(screen.getByRole("heading", { name: "Better, for a trade" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /4 hits to kill, PS Prapor LL2 trade/ }),
    ).toBeVisible();
    expect(screen.queryByText(/You have it/)).not.toBeInTheDocument();
  });

  it("says when nothing is sold, and what there is to find", async () => {
    setTestProfile(profileAt(1));
    const unsold = data.rounds
      .filter((r) => r.caliber === C556)
      .map((r) => ({ ...r, sources: [] }));
    await open({ ...data, rounds: unsold });
    expect(
      screen.getByText("Nothing. No trader sells 5.56x45 at your levels."),
    ).toBeInTheDocument();
    expect(screen.getByText(/^You can only find .+ in raid\.$/)).toBeInTheDocument();
    expect(
      details().getByText("No trader sells it and it can’t be crafted. Find it in raid."),
    ).toBeInTheDocument();
  });

  it("says there is nothing better, in the same words with no profile", async () => {
    const user = await open();
    await user.click(screen.getByRole("radio", { name: "No armor" }));
    expect(screen.getByRole("heading", { name: "Nothing better" })).toBeInTheDocument();
    expect(screen.getByText("Nothing in 5.56x45 kills in fewer.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^Better/ })).not.toBeInTheDocument();
  });

  it("reads out a best buy whose price isn't known", async () => {
    setTestProfile(LL2_PROFILE);
    const unpriced = data.rounds.map((r) => ({
      ...r,
      sources: r.sources.map((s) => ({ ...s, priceRUB: null })),
    }));
    await open({ ...data, rounds: unpriced });
    expect(screen.getByText(/^Best you can buy now: .* to kill, [^,]+\.$/)).toBeInTheDocument();
  });

  it("says why grenades have none", async () => {
    const user = await open();
    await user.selectOptions(caliber(), "40x46 grenades");
    expect(rounds()).toEqual(["M386"]);
    expect(screen.queryByRole("button", { name: /^Best / })).not.toBeInTheDocument();
    // Shown, and read out.
    expect(screen.getAllByText("These explode, so hits to kill don’t apply.")).toHaveLength(2);
    expect(details().getByText(/^It explodes/)).toBeInTheDocument();
  });

  it("explains a round that needs too many hits to chart", async () => {
    setTestProfile(LL2_PROFILE);
    const user = await open();
    await user.click(screen.getByRole("button", { name: "HP" }));
    expect(
      details().getByText(
        "It takes 23 hits, because the armor stops most of them. Aim for the head or legs.",
      ),
    ).toBeInTheDocument();
  });

  it("shows a source twice when the data has it twice", async () => {
    const errors = vi.spyOn(console, "error");
    const twice = data.rounds.map((r) => ({ ...r, sources: [...r.sources, ...r.sources] }));
    await open({ ...data, rounds: twice });
    expect(details().getAllByText("Peacekeeper LL4")).toHaveLength(2);
    expect(errors).not.toHaveBeenCalled();
  });
});

describe("the table", () => {
  it("does not simulate again for a search, a sort or a caliber", async () => {
    const user = await open();
    const simulate = vi.spyOn(evaluate, "evaluateRounds");
    await user.type(screen.getByRole("searchbox"), "m855");
    expect(rounds()).toEqual(["M855A1", "M855"]);
    await user.click(screen.getByRole("button", { name: /^Damage/ }));
    expect(screen.getByRole("columnheader", { name: "Damage" })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    await user.selectOptions(caliber(), "12 gauge");
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(simulate).not.toHaveBeenCalled();
    await user.click(screen.getByRole("radio", { name: "Class 6" }));
    expect(simulate).toHaveBeenCalled();
  });

  it("shows 50 of a long list, then all, and moves on to the first one added", async () => {
    const many = Array.from({ length: 70 }, (_, i) => ({
      ...data.rounds[0]!,
      id: `r${String(i).padStart(2, "0")}`,
      shortName: `R${i}`,
    }));
    const user = await open({ ...data, rounds: many });
    await user.selectOptions(caliber(), "All calibers");
    expect(rounds()).toHaveLength(50);
    await user.click(screen.getByRole("button", { name: "Show all 70" }));
    expect(rounds()).toHaveLength(70);
    expect(screen.getByRole("button", { name: rounds()[50]! })).toHaveFocus();
  });

  it("keeps an open round on show when a sort moves it past the cut", async () => {
    const many = Array.from({ length: 70 }, (_, i) => ({
      ...data.rounds[0]!,
      id: `r${String(i).padStart(2, "0")}`,
      shortName: `R${i}`,
      damage: 100 - i,
      penetration: i,
    }));
    const user = await open({ ...data, rounds: many });
    await user.selectOptions(caliber(), "All calibers");
    await user.click(screen.getByRole("button", { name: /^Pen/ }));
    await user.click(screen.getByRole("button", { name: "R69" }));
    await user.click(screen.getByRole("button", { name: /^Damage/ }));
    expect(screen.getByRole("button", { name: "R69" })).toHaveAttribute("aria-pressed", "true");
    // Nor does the list shorten under the player when they move on from it.
    await user.click(screen.getByRole("button", { name: "R9" }));
    expect(rounds()).toHaveLength(70);
  });

  it("reads out what the switch leaves", async () => {
    setTestProfile(LL2_PROFILE);
    const user = await open();
    expect(statuses()).toContain("11 rounds in 5.56x45");
    await user.click(screen.getByRole("switch", { name: "Only ones I can buy" }));
    expect(statuses()).toContain("5 of 11 rounds in 5.56x45");
  });

  it("can leave a search for the caliber it came from", async () => {
    const user = await open();
    await user.selectOptions(caliber(), "7.62x39");
    await user.type(screen.getByRole("searchbox"), "m855");
    expect(caliber()).toHaveValue("");
    await user.selectOptions(caliber(), "7.62x39");
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(rounds()).toContain("PS");
  });

  it("offers to show what a search found but the player can't buy", async () => {
    setTestProfile(LL2_PROFILE);
    const user = await open();
    await user.click(screen.getByRole("switch", { name: "Only ones I can buy" }));
    await user.type(screen.getByRole("searchbox"), "m995");
    expect(screen.getByText(/1 round is hidden because you can’t buy it/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "0 of 1 round matching “m995”" })).toBeVisible();
    expect(statuses()).toContain("0 of 1 round matching “m995”");
    await user.click(screen.getByRole("button", { name: "Show it" }));
    expect(rounds()).toEqual(["M995"]);
    expect(screen.getByRole("heading", { name: "1 round matching “m995”" })).toHaveFocus();
    await user.clear(screen.getByRole("searchbox"));
    await user.type(screen.getByRole("searchbox"), "blaster");
    expect(screen.getByText(/^No rounds match/)).toBeInTheDocument();
  });

  it("opens details under the row where there is no room beside it", async () => {
    setTestProfile(LL2_PROFILE);
    const media = stubMatchMedia(true);
    try {
      const user = await open();
      const m855 = () => screen.getByRole("button", { name: "M855" });
      expect(screen.queryByRole("region", { name: "Round details" })).toBeNull();
      expect(m855()).toHaveAttribute("aria-expanded", "false");
      await user.click(m855());
      expect(m855()).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByText("Where to get it")).toBeInTheDocument();
      await user.click(m855());
      expect(screen.queryByText("Where to get it")).not.toBeInTheDocument();
      // The best buy opens its row, and goes there.
      await user.click(best());
      await waitFor(() => expect(screen.getByRole("button", { name: "FMJ" })).toHaveFocus());
      expect(screen.getByRole("button", { name: "FMJ" })).toHaveAttribute("aria-expanded", "true");
    } finally {
      media.restore();
    }
  });
});

describe("the armor", () => {
  it("follows the vest and plate, and its class with them", async () => {
    const user = await open();
    await user.click(screen.getByRole("button", { name: "Change armor" }));
    const vest = screen.getByRole<HTMLSelectElement>("combobox", { name: "Vest" });
    await user.selectOptions(vest, screen.getByRole("option", { name: /^PACA/ }));
    expect(screen.getByRole("radio", { name: "Class 2" })).toBeChecked();
    expect(screen.queryByRole("combobox", { name: "Front plate" })).not.toBeInTheDocument();
    await user.selectOptions(vest, screen.getByRole("option", { name: "Hexgrid, plate only" }));
    const plate = screen.getByRole("combobox", { name: "Front plate" });
    expect(within(plate).queryByRole("option", { name: "No plate" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "No armor" }));
    expect(screen.getByText(/^Nothing in the way/)).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "Armor condition" })).not.toBeInTheDocument();
  });

  it("shows chances against new armor when there is none to be worn", async () => {
    setTestProfile(LL2_PROFILE);
    const user = await open();
    const chances = () =>
      within(screen.getByRole("row", { name: /^FMJ/ }))
        .getAllByRole("cell")
        .slice(1, 6)
        .map((cell) => cell.textContent);
    const fresh = chances();
    await user.click(screen.getByRole("radio", { name: "50%" }));
    expect(chances()).not.toEqual(fresh);
    await user.click(screen.getByRole("radio", { name: "No armor" }));
    expect(chances()).toEqual(fresh);
  });

  it("puts the picker away with the armor", async () => {
    const user = await open();
    await user.click(screen.getByRole("button", { name: "Change armor" }));
    await user.click(screen.getByRole("radio", { name: "No armor" }));
    await user.click(screen.getByRole("radio", { name: "Class 4" }));
    expect(screen.queryByRole("combobox", { name: "Vest" })).not.toBeInTheDocument();
  });

  it("does without a preset that isn't in the data", async () => {
    await open({ ...data, vests: [], plates: [] });
    expect(screen.getByRole("radio", { name: "No armor" })).toBeChecked();
    expect(rounds()).toHaveLength(11);
  });
});

describe("within a visit", () => {
  it("keeps what was picked while the player is on another page", async () => {
    const user = await open();
    await user.selectOptions(caliber(), "7.62x39");
    await user.click(screen.getByRole("radio", { name: "Class 5" }));
    await user.click(screen.getByRole("radio", { name: "75%" }));
    await user.click(screen.getByRole("button", { name: /^Damage/ }));
    await user.click(screen.getByRole("switch"));
    await act(() => user.router.navigate({ to: "/profile" }));
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    await act(() => user.router.navigate({ to: "/ammo" }));
    await screen.findByRole("table");
    expect(caliber().selectedOptions[0]).toHaveTextContent("7.62x39");
    expect(screen.getByRole("radio", { name: "Class 5" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "75%" })).toBeChecked();
    expect(screen.getByRole("switch")).toBeChecked();
    expect(screen.getByRole("columnheader", { name: "Damage" })).toHaveAttribute("aria-sort");
  });

  it("keeps the caliber when a build is saved in another tab, and opens on that one next", async () => {
    saveTestBuild({ weaponId: M4A1, name: "Night M4" }, "m4", 1);
    const user = await open();
    act(() => {
      saveTestBuild({ weaponId: PM, name: "New PM" }, "pm", 2);
      window.dispatchEvent(new StorageEvent("storage", { key: "tg:build:pm" }));
    });
    const chip = (name: RegExp) => screen.getByRole("button", { name });
    expect(chip(/^New PM/)).toHaveAttribute("aria-pressed", "false");
    expect(chip(/^Night M4/)).toHaveAttribute("aria-pressed", "true");
    expect(rounds()).toContain("M855");
    await act(() => user.router.navigate({ to: "/profile" }));
    await act(() => user.router.navigate({ to: "/ammo" }));
    await screen.findByRole("table");
    expect(chip(/^New PM/)).toHaveAttribute("aria-pressed", "true");
  });
});

describe("data that doesn't load", () => {
  it("says so, and loads on another try", async () => {
    const good = sourceOf(data);
    let fails = true;
    const ammo = () => (fails ? Promise.reject(new Error("The server said no.")) : good.ammo());
    await renderRoute("/ammo", { builderData: { ...good, ammo } });
    expect(await screen.findByText("The server said no.")).toBeInTheDocument();
    fails = false;
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Ammo" })).toHaveFocus();
  });

  it("asks for a reload when it is from another deploy", async () => {
    const ammo = () => Promise.reject(new SnapshotVersionError(0));
    await renderRoute("/ammo", { builderData: { ...sourceOf(data), ammo } });
    expect(await screen.findByRole("button", { name: "Reload" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });
});
