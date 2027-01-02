// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  staticBuilderDataSource,
  type AmmoData,
  type BuilderDataSource,
  type BuilderSnapshot,
  type Quest,
  type QuestData,
} from "@tarkov/data";
import {
  capturedAmmoData,
  capturedBuilderData,
  capturedQuestData,
} from "../../test/captured-data.js";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../../test/m4a1-24.js";
import { renderPage } from "../../test/render-page.js";
import { saveTestBuild, setTestProfile } from "../../test/saved-build.js";
import { setTestQuestLog } from "../../test/quest-player.js";
import { readSavedBuilds } from "../builds/saved-builds.js";
import { HomeBuilds } from "./builds.js";

const PM = "5448bd6b4bdc2dfc2f8b4569";
let snapshot: BuilderSnapshot;
let ammo: AmmoData;
let quests: QuestData;
let source: BuilderDataSource;
beforeAll(async () => {
  const captured = await capturedBuilderData();
  snapshot = captured.snapshot;
  ammo = await capturedAmmoData();
  quests = await capturedQuestData();
  source = staticBuilderDataSource(snapshot, captured.prices, ammo);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

const quest = (slug: string): Quest => quests.quests.find((q) => q.slug === slug)!;
async function open(gunsmith: readonly Quest[] = [], builderData = source) {
  await renderPage(<HomeBuilds gunsmith={gunsmith} />, { builderData });
  return userEvent.setup();
}
const row = (name: RegExp) => screen.findByRole("link", { name });
const names = () =>
  within(screen.getByRole("list", { name: "Builds" }))
    .getAllByRole("link")
    .map((a) => a.querySelector("b")?.textContent);

describe("the player's builds", () => {
  it("says what each does, costs, loads and waits for, last changed first", async () => {
    setTestProfile(LL2_PROFILE);
    const stock = snapshot.presets[PM]!.find((p) => p.isDefault)!;
    saveTestBuild({ weaponId: PM, attachments: stock.attachments }, "pm", 2);
    saveTestBuild({ weaponId: M4A1, attachments: M4A1_24, name: "Night M4" }, "m4", 1);
    await open();
    const night = await row(/^Night M4/);
    await waitFor(() => expect(night).toHaveTextContent("₽"));
    expect(names()).toEqual(["PM build", "Night M4"]);
    expect(night).toHaveAttribute("href", "/builds/m4");
    expect(night).toHaveTextContent("69.2 ergo, 68.8 recoil");
    expect(night).toHaveTextContent("Load FMJ: 10 hits to kill, ₽169 each");
    expect(night).toHaveTextContent(/needs Mechanic LL4/);
    expect(await row(/^PM build/)).toHaveTextContent("You can buy all of it");
    expect(screen.getByRole("link", { name: "All builds" })).toHaveAttribute("href", "/builds");
  });

  it("keeps a build of a gun that left the game, and says so", async () => {
    saveTestBuild({ weaponId: "gone", name: "Old gun" });
    await open();
    const old = await row(/^Old gun/);
    expect(old).toHaveTextContent("This build’s gun is no longer in the game.");
    expect(old).not.toHaveTextContent("Load");
  });

  it("doesn't say a player with no level set can buy it", async () => {
    saveTestBuild({ weaponId: M4A1, attachments: M4A1_24 });
    await open();
    await waitFor(async () => expect(await row(/^M4A1 build/)).toHaveTextContent("₽"));
    expect(screen.queryByText("You can buy all of it")).not.toBeInTheDocument();
    expect(screen.getByText(/best round traders sell/)).toBeVisible();
  });

  it("shows four of many until asked for the rest, and keeps the focus", async () => {
    for (let i = 1; i <= 6; i++) saveTestBuild({ weaponId: PM, name: `PM ${i}` }, `b${i}`, i);
    const user = await open();
    await row(/^PM 6/);
    expect(names()).toEqual(["PM 6", "PM 5", "PM 4", "PM 3"]);
    await user.click(screen.getByRole("button", { name: "Show all 6 builds", expanded: false }));
    expect(names()).toHaveLength(6);
    const less = screen.getByRole("button", { name: "Show fewer", expanded: true });
    expect(less).toHaveFocus();
    await user.click(less);
    expect(names()).toHaveLength(4);
  });
});

describe("data that doesn't load", () => {
  it("says so when the game data is missing, and tries again", async () => {
    saveTestBuild({ weaponId: PM });
    let fails = true;
    const user = await open([], {
      ...source,
      snapshot: () => (fails ? Promise.reject(new Error("offline")) : source.snapshot()),
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("Your builds didn’t load.");
    fails = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await row(/^PM build/)).toBeVisible();
  });

  it("shows the builds without prices or rounds, each with its own try again", async () => {
    setTestProfile(LL2_PROFILE);
    saveTestBuild({ weaponId: M4A1, attachments: M4A1_24 });
    let fails = true;
    const user = await open([], {
      ...source,
      prices: () => (fails ? Promise.reject(new Error("offline")) : source.prices()),
      ammo: () => (fails ? Promise.reject(new Error("offline")) : source.ammo()),
    });
    const m4 = await row(/^M4A1 build/);
    expect(m4).toHaveTextContent("69.2 ergo, 68.8 recoil");
    const alert = await screen.findByText("Prices didn’t load.", {}, { timeout: 4000 });
    expect(alert).toBeVisible();
    expect(screen.getByText("Rounds didn’t load.")).toBeVisible();
    expect(m4).not.toHaveTextContent("₽");
    expect(m4).not.toHaveTextContent("You can buy all of it");
    fails = false;
    for (const button of screen.getAllByRole("button", { name: "Try again" })) {
      await user.click(button);
    }
    await waitFor(() => expect(m4).toHaveTextContent("₽"));
    expect(m4).toHaveTextContent("Load FMJ");
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });
});

describe("Gunsmith quests", () => {
  const M4_QUEST = "gunsmith-m4a1-usec";

  it("opens the quest check on the player's own build of the gun", async () => {
    saveTestBuild({ weaponId: M4A1, attachments: M4A1_24 }, "older", 1);
    saveTestBuild({ weaponId: M4A1, attachments: M4A1_24 }, "newer", 2);
    await open([quest(M4_QUEST)]);
    const link = await row(/^Gunsmith - M4A1/);
    expect(link).toHaveAttribute("href", `/builds/newer?quest=${M4_QUEST}`);
    expect(link).toHaveTextContent("Mechanic wants a modded M4A1. No raid needed.");
    expect(link).toHaveTextContent("Find a build that passes");
  });

  it("starts one build from the stock gun when there is none, with no list of builds", async () => {
    const user = await open([quest(M4_QUEST)]);
    const button = await screen.findByRole("button", { name: /^Gunsmith - M4A1/ });
    expect(screen.getByRole("region", { name: "Guns your quests want" })).toBeVisible();
    expect(screen.queryByRole("list", { name: "Builds" })).not.toBeInTheDocument();
    await user.dblClick(button);
    const { builds } = readSavedBuilds();
    expect(builds).toHaveLength(1);
    const stock = snapshot.presets[M4A1]!.find((p) => p.isDefault)!;
    expect(builds[0]!.build).toMatchObject({ weaponId: M4A1, attachments: stock.attachments });
  });

  it("says when the browser won't store the new build", async () => {
    const user = await open([quest(M4_QUEST)]);
    const button = await screen.findByRole("button", { name: /^Gunsmith - M4A1/ });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    await user.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent(/let us save the build/);
  });

  it("opens the quest itself when its gun isn't in the Builder", async () => {
    await open([quest("gunsmith-mp-133")]);
    const link = await row(/^Gunsmith - MP-133/);
    expect(link).toHaveAttribute("href", "/quests?quest=gunsmith-mp-133");
    expect(link).toHaveTextContent("Mechanic wants a modded gun. No raid needed.");
  });

  it("names the gun still to do of a quest that wants two", async () => {
    const done = quest("gunsmith-master-part-8").steps[0]!;
    const one = quest("gunsmith-master-part-9");
    const asks = { ...one, steps: [done, ...one.steps] };
    setTestQuestLog({ active: [one.slug], progress: { [done.ids.at(-1)!]: 1 } });
    await open([asks]);
    expect(await screen.findByRole("button", { name: /modded M4A1/ })).toBeVisible();
  });

  it("shows three, then a way to the rest", async () => {
    const all = quests.quests.filter((q) => q.steps.some((s) => s.kind === "buildWeapon"));
    await open(all.slice(0, 5));
    const rest = await screen.findByRole("link", { name: "See 2 more in Quests" });
    expect(rest).toHaveAttribute("href", "/quests");
    expect(
      within(screen.getByRole("list", { name: "Gunsmith quests" })).getAllByRole("listitem"),
    ).toHaveLength(3);
  });
});
