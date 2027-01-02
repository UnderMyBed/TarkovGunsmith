// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { buildSiteData, staticBuilderDataSource, type BuilderDataSource } from "@tarkov/data";
import { shortName } from "../features/quests/book.js";
import { DESIGN_GATE, DESIGN_LOG } from "../features/hideout/testing.js";
import {
  capturedAmmoData,
  capturedBuilderData,
  capturedHideoutData,
  capturedMapData,
  capturedQuestData,
} from "../test/captured-data.js";
import { M4A1 } from "../test/m4a1-24.js";
import { DESIGN_QUEST_LOG, setTestQuestLog } from "../test/quest-player.js";
import { renderRoute } from "../test/render-route.js";
import { saveTestBuild, setTestProfile } from "../test/saved-build.js";

let builderData: BuilderDataSource;
beforeAll(async () => {
  const [{ snapshot, prices }, ammo, quests, hideout, maps] = await Promise.all([
    capturedBuilderData(),
    capturedAmmoData(),
    capturedQuestData(),
    capturedHideoutData(),
    capturedMapData(),
  ]);
  const site = buildSiteData({ snapshot, ammo, quests, hideout, maps }, shortName);
  builderData = staticBuilderDataSource(
    snapshot,
    prices,
    ammo,
    quests,
    hideout,
    undefined,
    maps,
    site,
  );
});
beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

const title = (name: RegExp | string) => screen.findByRole("heading", { level: 1, name });
const main = () => within(screen.getByRole("main"));
const setHideout = () => localStorage.setItem("tg:hideout", JSON.stringify(DESIGN_LOG));

describe("/", () => {
  it("asks a first visitor for their level, and links every map", async () => {
    await renderRoute("/", { builderData });
    expect(await title("Know what to do next in Tarkov")).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Open a map" })).toBeInTheDocument();
  });

  it("is no first visit for who has only a build, and asks for their level", async () => {
    saveTestBuild({ weaponId: M4A1 });
    await renderRoute("/", { builderData });
    expect(await title("What are you working on?")).toBeInTheDocument();
    expect(main().getByRole("link", { name: /Set your level/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Build a gun/ })).toBeNull();
    expect(screen.queryByRole("region", { name: "Best rounds you can buy now" })).toBeNull();
    expect(await screen.findByRole("region", { name: "Your builds" })).toBeInTheDocument();
  });

  it("asks for everything else once the level is set", async () => {
    setTestProfile(DESIGN_GATE);
    await renderRoute("/", { builderData });
    expect(await title("What are you working on?")).toBeInTheDocument();
    for (const name of [/TarkovTracker/, /Add your quests/, /Set your hideout/, /Build a gun/]) {
      expect(screen.getByRole("link", { name })).toBeInTheDocument();
    }
    expect(main().queryByRole("link", { name: /Set your level/ })).toBeNull();
  });

  it("counts quests the data doesn't have as none", async () => {
    setTestProfile(DESIGN_GATE);
    setTestQuestLog({ active: ["gone-from-the-game"] });
    await renderRoute("/", { builderData });
    expect(await title("What are you working on?")).toBeInTheDocument();
  });

  it("shows the raid, one list to keep and the hideout, and asks only for a build", async () => {
    setTestProfile(DESIGN_GATE);
    setTestQuestLog(DESIGN_QUEST_LOG);
    setHideout();
    await renderRoute("/", { builderData });
    expect(await title("Next raid: Customs")).toBeInTheDocument();
    const keep = await screen.findByRole("region", { name: "Keep these if you find them" });
    expect(within(keep).getByText("Graphics card")).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Hideout" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Build a gun/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Set your hideout/ })).toBeNull();
    expect(screen.queryByRole("region", { name: "Open a map" })).toBeNull();
  });
});
