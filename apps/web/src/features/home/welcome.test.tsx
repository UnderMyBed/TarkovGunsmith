// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  FLEA_UNLOCK_LEVEL,
  clearPlayerProfile,
  readPlayerProfile,
  setQuestProgress,
  readQuestProgress,
  type SiteData,
} from "@tarkov/data";
import { renderPage } from "../../test/render-page.js";
import { HomeWelcome } from "./welcome.js";

afterEach(() => {
  cleanup();
  clearPlayerProfile();
  localStorage.clear();
});
const SITE: SiteData = {
  schema: 1,
  source: "fixtures",
  dataAsOf: "2027-01-01T00:00:00.000Z",
  counts: { guns: 167, rounds: 194, quests: 527, stations: 27, maps: 14 },
  maps: [],
};

async function open(site: SiteData | undefined = SITE) {
  await renderPage(<HomeWelcome site={site} />);
  return userEvent.setup();
}
const level = () => screen.getByRole("textbox", { name: "Your level" });
const save = () => screen.getByRole("button", { name: "Save" });

describe("HomeWelcome", () => {
  it("writes nothing until Save, then the level, every trader and the flea market", async () => {
    const user = await open();
    await user.clear(level());
    await user.type(level(), "26");
    await user.click(screen.getByRole("radio", { name: "LL3" }));
    expect(readPlayerProfile().hasProfile).toBe(false);
    await user.click(save());
    const { profile, hasProfile } = readPlayerProfile();
    expect(hasProfile).toBe(true);
    expect(profile).toMatchObject({ level: 26, flea: true });
    expect(new Set(Object.values(profile.traders))).toEqual(new Set([3]));
  });

  it("has the flea market from the level that opens it, whatever the traders", async () => {
    const user = await open();
    await user.clear(level());
    await user.type(level(), String(FLEA_UNLOCK_LEVEL - 1));
    await user.click(screen.getByRole("radio", { name: "LL4" }));
    await user.click(save());
    expect(readPlayerProfile().profile).toMatchObject({ level: 19, flea: false });
    await user.click(screen.getByRole("button", { name: "One level up" }));
    await user.type(level(), "{Enter}");
    expect(readPlayerProfile().profile).toMatchObject({ level: 20, flea: true });
  });

  it("keeps the level from 1 to 99, and the last one when left blank", async () => {
    const user = await open();
    expect(level()).toHaveValue("1");
    expect(screen.getByRole("button", { name: "One level down" })).toBeDisabled();
    await user.clear(level());
    await user.type(level(), "150");
    await user.tab();
    expect(level()).toHaveValue("99");
    await user.clear(level());
    await user.tab();
    expect(level()).toHaveValue("99");
  });

  it("keeps quests already finished", async () => {
    setQuestProgress({ ...readQuestProgress().progress, done: ["debut"] });
    const user = await open();
    await user.click(save());
    expect(readPlayerProfile().profile.completedQuests).toEqual(["debut"]);
  });

  it("links to the import and the five pages, with how much each holds", async () => {
    await open();
    expect(screen.getByRole("link", { name: "Import from TarkovTracker instead" })).toHaveAttribute(
      "href",
      "/profile#tarkovtracker",
    );
    for (const [name, href] of [
      [/^Builds.*167 guns$/, "/builds"],
      [/^Ammo.*194 rounds$/, "/ammo"],
      [/^Quests.*527 quests$/, "/quests"],
      [/^Hideout.*27 stations$/, "/hideout"],
      [/^Maps.*14 maps$/, "/maps"],
    ] as const) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
    }
  });

  it("gives no number it doesn't know", async () => {
    await renderPage(<HomeWelcome site={undefined} />);
    expect(screen.getByRole("link", { name: /^Builds/ })).not.toHaveTextContent(/\d/);
  });
});
