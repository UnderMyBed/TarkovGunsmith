// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { staticBuilderDataSource, type BuilderDataSource } from "@tarkov/data";
import { fittedParts, statOf } from "../../../test/build-page.js";
import { capturedBuilderData } from "../../../test/captured-data.js";
import { stubMatchMedia } from "../../../test/match-media.js";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../../../test/m4a1-24.js";
import { renderRoute } from "../../../test/render-route.js";
import type { Bought } from "../buy/buy-plan.js";
import { saveTestBuild, setTestProfile } from "../../../test/saved-build.js";

/* The Buy list and the Quest check on the 24-part M4A1, through the real `/builds/:id` route. */

let builderData: BuilderDataSource;
beforeAll(async () => {
  const { snapshot, prices } = await capturedBuilderData();
  builderData = staticBuilderDataSource(snapshot, prices);
});

beforeEach(() => {
  setTestProfile(LL2_PROFILE);
  saveTestBuild({ weaponId: M4A1, attachments: M4A1_24 });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

async function open(tab: "Buy list" | "Quest", source: BuilderDataSource = builderData) {
  const view = await renderRoute("/builds/mine", { builderData: source });
  await waitFor(() => expect(fittedParts()).toHaveLength(24));
  const user = userEvent.setup();
  await user.click(await screen.findByRole("tab", { name: tab }));
  return { user, ...view };
}
const panel = (name: string) => within(screen.getByRole("region", { name }));
const buy = () => panel("Buy list");
const roubles = (text: string | null) =>
  Number(/₽([\d,]+)/.exec(text ?? "")![1]!.replaceAll(",", ""));
const headline = () => buy().getByRole("status");

describe("the Buy list", () => {
  it("starts from the price on the strip, and names what can't be bought", async () => {
    await open("Buy list");
    expect(headline()).toHaveTextContent(/, plus one part you can’t get yet$/);
    expect(roubles(headline().textContent)).toBe(roubles(statOf("Price").textContent));
    expect(buy().getByText("23 parts to buy. Tick them off as you go.")).toBeInTheDocument();
    const cannot = within(buy().getByRole("region", { name: "You can’t buy this yet" }));
    expect(cannot.getByRole("checkbox", { name: /D-60.*Mechanic LL4/ })).not.toBeChecked();
    expect(buy().getByRole("heading", { name: /^Start with the / })).toBeInTheDocument();
  });

  it("takes a ticked part off the total, and keeps it ticked through a swap and a reload", async () => {
    const { user, unmount } = await open("Buy list");
    const before = roubles(headline().textContent);
    const flea = within(buy().getByRole("region", { name: "Flea market" }));
    const first = flea.getAllByRole("checkbox")[0]!;
    const price = roubles(first.closest("label")!.textContent);
    const name = first.closest("label")!.textContent;
    await user.click(first);
    expect(roubles(headline().textContent)).toBe(before - price);
    expect(headline()).toHaveTextContent(/left to spend/);
    expect(buy().getByText(/^1 of \d+ parts bought\./)).toBeInTheDocument();

    // Undo is for the build: there is nothing to undo.
    expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
    unmount();
    await open("Buy list");
    expect(buy().getByRole("checkbox", { name })).toBeChecked();
    expect(roubles(headline().textContent)).toBe(before - price);
  });

  it("says what level a dogtag has to be", async () => {
    const { snapshot, prices } = await capturedBuilderData();
    const part = M4A1_24["mod_pistol_grip"]!;
    const trader = { normalizedName: "skier" };
    const vendor = {
      __typename: "TraderBarter" as const,
      ...trader,
      trader,
      minTraderLevel: 1,
      taskUnlock: null,
      barterId: "tags",
      offeredCount: 1,
      requiredItems: [{ itemId: "dogtag", count: 4, attributes: { minLevel: 15 } }],
    };
    const changed = {
      ...snapshot,
      offers: { ...snapshot.offers, [part]: [{ kind: "barter" as const, vendor }] },
      ingredientNames: { ...snapshot.ingredientNames, dogtag: "Dogtag BEAR" },
    };
    await open("Buy list", staticBuilderDataSource(changed, prices));
    expect(buy().getByText("Trade 4 × Dogtag BEAR (level 15 or higher)")).toBeInTheDocument();
  });

  it("is done when everything is ticked", async () => {
    const { user } = await open("Buy list");
    for (const box of buy().getAllByRole("checkbox")) await user.click(box);
    expect(headline()).toHaveTextContent("You have everything for this build");
  });

  it("lists the parts but no total without prices", async () => {
    await open("Buy list", {
      ...builderData,
      prices: () => Promise.reject(new Error("no prices")),
    });
    await waitFor(() => expect(headline()).toHaveTextContent("Prices didn’t load"));
    expect(buy().getAllByRole("checkbox").length).toBeGreaterThan(10);
    expect(buy().queryByText(/₽/)).not.toBeInTheDocument();
  });
});

describe("the Buy list as the build and the traders change", () => {
  /** Opens the Buy list on one of the M4A1's presets. */
  async function openPreset(name: string, profile: object, bought: Bought | null = null) {
    const { snapshot } = await capturedBuilderData();
    const preset = snapshot.presets[M4A1]!.find((p) => p.name.endsWith(name))!;
    saveTestBuild({ weaponId: M4A1, attachments: preset.attachments, bought });
    setTestProfile({ ...LL2_PROFILE, ...profile });
    await renderRoute("/builds/mine", { builderData });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("tab", { name: "Buy list" }));
    return user;
  }
  const presetId = async (name: string) =>
    (await capturedBuilderData()).snapshot.presets[M4A1]!.find((p) => p.name.endsWith(name))!.id;

  it("offers the gun that brings parts the player can't buy, and says what it costs", async () => {
    const parts = { "a-part-no-longer-on-the-build": 1 };
    const carbine = await presetId("Carbine");
    const user = await openPreset(
      "2k17 NY",
      { flea: false },
      { weaponId: M4A1, presetId: carbine, gun: false, parts },
    );
    const offer = await buy().findByText(/^Buying the SOPMOD II gun instead gets you the /);
    expect(offer).toHaveTextContent(/, which you can’t buy alone yet, for ₽[\d,]+ more\.$/);
    await user.click(buy().getByRole("button", { name: "Switch to it" }));
    expect(buy().getByRole("heading", { name: /^Start with the SOPMOD II gun/ })).toBeVisible();
    expect(buy().queryByRole("button", { name: "Switch to it" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Buy list" })).toHaveFocus();
  });

  it("says a gun can't be bought yet, and lists it as the preset it comes as", async () => {
    const traders = Object.fromEntries(Object.keys(LL2_PROFILE.traders).map((t) => [t, 1]));
    await openPreset("Carbine", { level: 1, flea: false, traders });
    expect(headline()).toHaveTextContent("You can’t buy this gun yet");
    const gun = within(buy().getByRole("region", { name: "Start with the Carbine gun" }));
    expect(gun.getByRole("checkbox", { name: /Peacekeeper LL2/ })).toBeInTheDocument();
    expect(gun.getAllByText("Included").length).toBeGreaterThan(5);
    // Every part comes with it: nothing is listed to buy apart.
    expect(buy().getAllByRole("checkbox")).toHaveLength(1);
  });
});

describe("the Quest check", () => {
  const checks = () =>
    panel("Quest")
      .getAllByRole("listitem")
      .map((li) => `${within(li).getByRole("img").getAttribute("aria-label")} ${li.textContent}`);

  it("says which rules the build passes, and when the quest opens", async () => {
    await open("Quest");
    expect(panel("Quest").getByRole("heading", { name: "Gunsmith - M4A1" })).toBeInTheDocument();
    expect(panel("Quest").getByRole("status")).toHaveTextContent("This build passes 5 of 6.");
    expect(checks()).toEqual([
      "Passes Sound suppressorAnyFitted",
      "Passes Magazine60 rounds or more60 rounds",
      "Passes Ergonomics37 or more69.2",
      "Passes Total recoil300 or less266.5",
      "Passes Sight range800 m or more800 m",
      "Fails Weight3.8 kg or less5.37 kg",
    ]);
    expect(panel("Quest").getByText(/Mechanic LL3.*Only USEC/)).toBeInTheDocument();
    expect(panel("Quest").getByText(/also check its durability/)).toBeInTheDocument();
  });

  it("checks another quest that asks for the same gun, part by part", async () => {
    const { user } = await open("Quest");
    const picker = panel("Quest").getByRole("combobox", { name: "2 quests ask for this gun" });
    await user.selectOptions(picker, "Gunsmith Master - Part 9");
    expect(panel("Quest").getAllByText("This exact part")).toHaveLength(3);
    expect(panel("Quest").getByRole("status")).toHaveTextContent(/^This build passes \d of 7\.$/);
    // It is still the one picked after going to swap a part.
    const picked = panel("Quest").getByRole("combobox");
    const value = (picked as HTMLSelectElement).value;
    await user.click(screen.getByRole("tab", { name: "Swap part" }));
    await user.click(screen.getByRole("tab", { name: "Quest" }));
    expect(panel("Quest").getByRole("combobox")).toHaveValue(value);
  });

  it("starts on the first quest not done, and has no tab for a gun no quest asks for", async () => {
    setTestProfile({
      ...LL2_PROFILE,
      mode: "advanced",
      completedQuests: ["gunsmith-m4a1-usec"],
    });
    await open("Quest");
    expect(
      panel("Quest").getByRole("heading", { name: "Gunsmith Master - Part 9" }),
    ).toBeInTheDocument();
    cleanup();
    const { snapshot } = await capturedBuilderData();
    const pm = snapshot.weapons.find((w) => w.shortName === "PM")!;
    await renderRoute(saveTestBuild({ weaponId: pm.id }, "pm"), { builderData });
    expect(await screen.findByRole("tab", { name: "Buy list" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Quest" })).not.toBeInTheDocument();
  });

  it("opens from a link that names the quest, also where the parts and panel take turns", async () => {
    const media = stubMatchMedia(true);
    try {
      await renderRoute("/builds/mine?quest=gunsmith-master-part-9", { builderData });
      expect(
        await screen.findByRole("heading", { name: "Gunsmith Master - Part 9" }),
      ).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: "Quest", selected: true })).toBeInTheDocument();
    } finally {
      media.restore();
    }
  });

  it("shows the build on the way back from Auto build, not the link's quest again", async () => {
    const { router } = await renderRoute("/builds/mine?quest=gunsmith-master-part-9", {
      builderData,
    });
    await screen.findByRole("tab", { name: "Quest", selected: true });
    await act(() =>
      router.navigate({ to: "/builds/$id", params: { id: "mine" }, search: { view: "auto" } }),
    );
    await waitFor(() => expect(screen.queryByRole("tab", { name: "Quest" })).toBeNull());
    act(() => router.history.back());
    expect(await screen.findByRole("tab", { name: "Swap part", selected: true })).toBeVisible();
  });

  it("opens as usual from a link whose quest doesn't ask for this gun", async () => {
    const pm = "5448bd6b4bdc2dfc2f8b4569";
    const path = saveTestBuild({ weaponId: pm }, "pm");
    await renderRoute(`${path}?quest=gunsmith-m4a1-usec`, { builderData });
    expect(await screen.findByRole("tab", { name: "Swap part", selected: true })).toBeVisible();
  });
});
