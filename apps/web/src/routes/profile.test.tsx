// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  clearPlayerProfile,
  readHideoutLog,
  readQuestProgress,
  setHideoutLog,
  setHideoutSeen,
  setPlayerProfile,
  setQuestProgress,
  staticBuilderDataSource,
  type BuilderDataSource,
  type HideoutLog,
  type QuestProgress,
} from "@tarkov/data";
import { readBackup, writeBackup } from "../features/builds/backup.js";
import { readSavedBuilds } from "../features/builds/saved-builds.js";
import {
  capturedBuilderData,
  capturedHideoutData,
  capturedQuestData,
} from "../test/captured-data.js";
import { LL2_PROFILE, M4A1 } from "../test/m4a1-24.js";
import { renderRoute } from "../test/render-route.js";
import { saveTestBuild, setTestProfile } from "../test/saved-build.js";

let builderData: BuilderDataSource;
beforeAll(async () => {
  const { snapshot, prices } = await capturedBuilderData();
  const [quests, hideout] = [await capturedQuestData(), await capturedHideoutData()];
  builderData = staticBuilderDataSource(snapshot, prices, undefined, quests, hideout);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearPlayerProfile();
  localStorage.clear();
});

const QUESTS: QuestProgress = {
  faction: "BEAR",
  active: ["crisis", "shortage"],
  failed: [],
  progress: { "60f028f85caf08029e0d6277": 9 },
  done: ["debut"],
};
const quests = () => readQuestProgress().progress;
const HIDEOUT: HideoutLog = {
  version: 1,
  levels: { generator: 2, security: 1, vents: 1 },
  items: { "5c06779c86f77426e00dd782": 6, "5d1b2fa286f77425227d1674:fir": 2 },
};
const hideout = () => readHideoutLog().log;

async function open(data = builderData) {
  await renderRoute("/profile", { builderData: data });
  await screen.findByRole("heading", { level: 1, name: "Your profile" });
  return userEvent.setup();
}
const stored = () => JSON.parse(localStorage.getItem("tg:player-profile") ?? "null") as unknown;
const group = (name: string) => within(screen.getByRole("radiogroup", { name }));
const chosen = (name: string) =>
  group(name)
    .getAllByRole<HTMLInputElement>("radio")
    .filter((r) => r.checked)
    .map((r) => r.closest("label")!.textContent);
const level = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Level" });

describe("the profile", () => {
  it("shows nothing chosen until something is, then starts from one trader level", async () => {
    const user = await open();
    expect(chosen("Prapor's level")).toEqual([]);
    expect(chosen("Use the flea market")).toEqual([]);
    expect(stored()).toBeNull();
    await user.click(screen.getByRole("button", { name: "Every trader at LL3" }));
    expect(chosen("Prapor's level")).toEqual(["LL3"]);
    expect(chosen("Jaeger's level")).toEqual(["LL3"]);
    expect(stored()).toMatchObject({ traders: { prapor: 3, jaeger: 3 } });
    expect(screen.queryByRole("region", { name: "Quick start" })).not.toBeInTheDocument();
    // The button is gone; Tab goes on from the settings it filled in.
    expect(screen.getByRole("group", { name: "Your settings" })).toHaveFocus();
    await user.tab();
    expect(group("Prapor's level").getByRole("radio", { name: "LL3" })).toHaveFocus();
  });

  it("says so when the browser won't keep it", async () => {
    const user = await open();
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    await user.click(screen.getByRole("button", { name: "Every trader at LL2" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Your changes aren't being saved");
    setItem.mockRestore();
    await user.click(group("Mechanic's level").getByRole("radio", { name: "LL4" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("saves each choice as it is made", async () => {
    setTestProfile(LL2_PROFILE);
    const user = await open();
    await user.click(group("Mechanic's level").getByRole("radio", { name: "LL4" }));
    await user.click(group("Use the flea market").getByRole("radio", { name: "No" }));
    await user.click(screen.getByRole("button", { name: "One level up" }));
    expect(stored()).toEqual({
      ...LL2_PROFILE,
      level: 27,
      flea: false,
      traders: { ...LL2_PROFILE.traders, mechanic: 4 },
    });
    expect(screen.getByRole("link", { name: "Level 27, traders LL2 to LL4" })).toBeInTheDocument();
  });

  it("has the import where a link to it scrolls", async () => {
    await open();
    expect(document.getElementById("tarkovtracker")).toBe(
      screen.getByRole("region", { name: "Import from TarkovTracker" }),
    );
  });

  it("takes a typed level, keeps it in range, and puts it back when left blank", async () => {
    setTestProfile(LL2_PROFILE);
    const user = await open();
    await user.clear(level());
    expect(stored()).toMatchObject({ level: 26 });
    await user.tab();
    expect(level()).toHaveValue("26");
    await user.clear(level());
    await user.type(level(), "450");
    await user.tab();
    expect(level()).toHaveValue("99");
    expect(screen.getByRole("button", { name: "One level up" })).toBeDisabled();
  });

  it("lists the quests to tick once they are checked", async () => {
    setTestProfile(LL2_PROFILE);
    const user = await open();
    expect(screen.queryByRole("region", { name: "Quests you’ve finished" })).toBeNull();
    await user.click(group("Check quests").getByRole("radio", { name: "Yes" }));
    const quests = within(screen.getByRole("region", { name: "Quests you’ve finished" }));
    const box = await quests.findByRole("checkbox", { name: "Gunsmith - M4A1" });
    await user.click(box);
    expect(stored()).toMatchObject({ mode: "advanced", completedQuests: ["gunsmith-m4a1-usec"] });
    expect(quests.getByText(/You’ve finished 1 of these \d+\./)).toBeInTheDocument();

    await user.type(quests.getByRole("searchbox"), "gunsmith - m4");
    expect(quests.getAllByRole("listitem")).toHaveLength(1);
    await user.click(quests.getByRole("checkbox", { name: "Hide finished" }));
    expect(quests.getByText("No quest matches “gunsmith - m4”.")).toBeInTheDocument();
    await user.click(quests.getByRole("checkbox", { name: "Hide finished" }));
    await user.click(quests.getByRole("checkbox", { name: "Gunsmith - M4A1" }));
    expect(stored()).toMatchObject({ completedQuests: [] });
  });

  it("leaves the other side's quests out of the list and its count", async () => {
    setTestProfile({ ...LL2_PROFILE, mode: "advanced" });
    const user = await open();
    const quests = within(screen.getByRole("region", { name: "Quests you’ve finished" }));
    await quests.findByRole("checkbox", { name: "Gunsmith - M4A1" });
    const all = quests.getAllByRole("listitem").length;
    await user.click(group("Faction").getByRole("radio", { name: "BEAR" }));
    expect(quests.queryByRole("checkbox", { name: "Gunsmith - M4A1" })).toBeNull();
    expect(
      quests.getByText(`You’ve finished 0 of these ${all - 1}.`, { exact: false }),
    ).toBeInTheDocument();
    await user.click(group("Faction").getByRole("radio", { name: "USEC" }));
    expect(quests.getAllByRole("listitem")).toHaveLength(all);
  });

  it("sets a faction and unsets it, and makes no profile for it", async () => {
    const user = await open();
    expect(chosen("Faction")).toEqual(["Not set"]);
    await user.click(group("Faction").getByRole("radio", { name: "BEAR" }));
    expect(chosen("Faction")).toEqual(["BEAR"]);
    expect(quests().faction).toBe("BEAR");
    expect(stored()).toBeNull();
    await user.click(group("Faction").getByRole("radio", { name: "Not set" }));
    expect(quests().faction).toBeNull();
  });

  it("says so when the browser won't keep the quests", async () => {
    const user = await open();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    await user.click(group("Faction").getByRole("radio", { name: "USEC" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Your changes aren't being saved");
  });

  it("says to reload when a later version's quests are stored, and doesn't blame storage", async () => {
    localStorage.setItem("tg:quest-log", '{"version":2}');
    const user = await open();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(group("Faction").getByRole("radio", { name: "USEC" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/newer version of the site.*Reload/);
    expect(screen.getByRole("alert")).not.toHaveTextContent("storage");
  });

  it("removes quests that have no profile with them", async () => {
    setQuestProgress(QUESTS);
    const user = await open();
    expect(screen.queryByRole("button", { name: "Remove my profile" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove my quests" }));
    expect(screen.getByRole("alert")).toHaveTextContent("all your quest progress");
    await user.click(screen.getByRole("button", { name: "Remove my quests" }));
    expect(quests()).toMatchObject({ faction: null, active: [], done: [] });
    expect(screen.getByText("Your quests were removed.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove my quests" })).not.toBeInTheDocument();
  });

  it("removes a hideout with no profile, alone or with the quests", async () => {
    setHideoutLog(HIDEOUT);
    const user = await open();
    await user.click(screen.getByRole("button", { name: "Remove my hideout" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Remove your hideout from this browser? That’s your station levels and item counts. Your builds stay.",
    );
    await user.click(screen.getByRole("button", { name: "Remove my hideout" }));
    expect(readHideoutLog().hasLog).toBe(false);
    expect(screen.getByText("Your hideout was removed.")).toBeInTheDocument();

    act(() => {
      setHideoutLog(HIDEOUT);
      setQuestProgress(QUESTS);
    });
    await user.click(screen.getByRole("button", { name: "Remove my quests and hideout" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Remove all your quest progress and your hideout from this browser? That’s your quest list, what you’ve finished and your step counts, and your station levels and item counts.",
    );
    await user.click(screen.getByRole("button", { name: "Remove my quests and hideout" }));
    expect(quests().active).toEqual([]);
    expect(readHideoutLog().hasLog).toBe(false);
    expect(screen.getByText("Your quests and hideout were removed.")).toBeInTheDocument();
  });

  it("says the hideout goes with the profile", async () => {
    setTestProfile(LL2_PROFILE);
    setHideoutLog(HIDEOUT);
    setHideoutSeen();
    const user = await open();
    await user.click(screen.getByRole("button", { name: "Remove my profile" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Remove your level, traders, all your quest progress and your hideout from this browser?",
    );
    await user.click(screen.getByRole("button", { name: "Remove my profile" }));
    expect(localStorage.getItem("tg:hideout")).toBeNull();
    expect(localStorage.getItem("tg:hideout-seen")).toBeNull();
    expect(screen.getByText("Your profile, quests and hideout were removed.")).toBeInTheDocument();
  });

  it.each([
    ["a later version's hideout", "hideout", "tg:hideout", '{"version":2,"levels":{"vents":3}}'],
    ["a broken hideout", "hideout", "tg:hideout", "{broken"],
    ["a later version's quests", "quests", "tg:quest-log", '{"version":2,"active":["debut"]}'],
  ])("names %s it can't read before removing it, with a profile or alone", async (_, ...entry) => {
    const [what, key, text] = entry;
    const unread = `This version of the site can’t read the ${what} stored here.`;
    localStorage.setItem(key, text);
    const user = await open();
    await user.click(screen.getByRole("button", { name: `Remove my ${what}` }));
    expect(screen.getByRole("alert")).toHaveTextContent(unread);
    expect(localStorage.getItem(key)).toBe(text);
    await user.click(screen.getByRole("button", { name: `Remove my ${what}` }));
    expect(localStorage.getItem(key)).toBeNull();
    expect(screen.queryByRole("button", { name: /^Remove my/ })).not.toBeInTheDocument();

    localStorage.setItem(key, text);
    act(() => setPlayerProfile(LL2_PROFILE));
    await user.click(screen.getByRole("button", { name: "Remove my profile" }));
    expect(screen.getByRole("alert")).toHaveTextContent(unread);
  });

  it("names both when neither the quests nor the hideout can be read", async () => {
    localStorage.setItem("tg:hideout", "{broken");
    localStorage.setItem("tg:quest-log", "{broken");
    const user = await open();
    await user.click(screen.getByRole("button", { name: "Remove my quests and hideout" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "This version of the site can’t read the quests and hideout stored here. Your builds stay.",
    );
  });

  it("links to the hideout, and says how far it is", async () => {
    await open();
    expect(screen.getByRole("link", { name: "Set your station levels" })).toHaveAttribute(
      "href",
      "/hideout",
    );
    act(() => setHideoutLog(HIDEOUT));
    expect(screen.getByRole("link", { name: "4 station levels built" })).toBeInTheDocument();
  });

  it("says to reload when a later version's hideout is stored, or blames storage", async () => {
    localStorage.setItem("tg:hideout", '{"version":2}');
    await open();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    act(() => setHideoutLog(HIDEOUT));
    expect(screen.getByRole("alert")).toHaveTextContent(
      /changes to your hideout aren’t being saved: a newer version of the site.*Reload/,
    );
    localStorage.setItem("tg:quest-log", '{"version":2}');
    act(() => setQuestProgress(QUESTS));
    expect(screen.getByRole("alert")).toHaveTextContent("changes to quests and your hideout");

    act(() => {
      localStorage.clear();
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    act(() => setHideoutLog(HIDEOUT));
    expect(screen.getByRole("alert")).toHaveTextContent("storage is full or turned off");
  });

  it("takes a quest ticked here off the player's list, and links to all of them", async () => {
    setPlayerProfile({ ...LL2_PROFILE, mode: "advanced" });
    setQuestProgress({ ...QUESTS, active: ["i-need-more-power", "crisis"] });
    const user = await open();
    await user.click(await screen.findByRole("checkbox", { name: "I Need More Power" }));
    expect(quests()).toMatchObject({ active: ["crisis"], done: ["debut", "i-need-more-power"] });
    expect(screen.getByRole("link", { name: "See all your quests" })).toHaveAttribute(
      "href",
      "/quests",
    );
  });

  it("moves quests finished without a profile into the first one", async () => {
    setQuestProgress(QUESTS);
    const user = await open();
    await user.click(screen.getByRole("button", { name: "Every trader at LL3" }));
    expect(stored()).toMatchObject({ completedQuests: ["debut"] });
    expect(quests()).toEqual(QUESTS);
  });

  it("asks before removing it, and keeps the builds", async () => {
    setTestProfile(LL2_PROFILE);
    setQuestProgress({ ...QUESTS, done: [] });
    saveTestBuild({ weaponId: M4A1 });
    const user = await open();
    await user.click(screen.getByRole("button", { name: "Remove my profile" }));
    expect(screen.getByRole("alert")).toHaveTextContent("all your quest progress");
    await user.tab();
    await user.tab();
    expect(screen.getByRole("button", { name: "Keep it" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(stored()).toEqual(LL2_PROFILE);
    await user.tab();
    expect(screen.getByRole("button", { name: "Remove my profile" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Remove my profile" }));
    await user.click(screen.getByRole("button", { name: "Remove my profile" }));
    expect(stored()).toBeNull();
    expect(quests()).toMatchObject({ faction: null, active: [], progress: {} });
    expect(readSavedBuilds().builds).toHaveLength(1);
    expect(screen.getByText("Your profile and quests were removed.")).toBeInTheDocument();
    expect(document.body).not.toHaveFocus();
    expect(screen.getByRole("link", { name: "Set your level" })).toBeInTheDocument();
  });
});

describe("importing from TarkovTracker", () => {
  const answer = (status: number, body: object = {}) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status }))),
    );
  const importWith = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(screen.getByLabelText("TarkovTracker token"), "tt-token");
    await user.click(screen.getByRole("button", { name: "Import" }));
  };

  it("sets the level and quests and checks quests from then on", async () => {
    const { snapshot } = await capturedBuilderData();
    const quest = snapshot.tasks[0]!;
    answer(200, {
      data: {
        tasksProgress: [{ id: quest.id, complete: true }],
        taskObjectivesProgress: [],
        playerLevel: 31,
        pmcFaction: "USEC",
      },
      meta: { self: "x" },
    });
    const user = await open();
    await waitFor(() => expect(screen.getByRole("button", { name: "Import" })).toBeDisabled());
    await importWith(user);
    expect(
      await screen.findByText("Imported: level 31, 1 of 108 quests finished and 0 in progress."),
    ).toBeVisible();
    expect(stored()).toMatchObject({
      level: 31,
      mode: "advanced",
      completedQuests: [quest.normalizedName],
    });
    await user.tab();
    expect(screen.getByRole("button", { name: "Import again" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Forget the token" }));
    expect(screen.getByLabelText("TarkovTracker token")).toHaveValue("");
    await user.tab();
    expect(screen.getByLabelText("TarkovTracker token")).toHaveFocus();
    expect(stored()).toMatchObject({ level: 31 });
  });

  it("brings in quests the Builder has no use for, and loads them only for an import", async () => {
    const load = vi.spyOn(builderData, "quests");
    answer(200, {
      data: {
        tasksProgress: [
          { id: "597a171586f77405ba6887d3", complete: true },
          { id: "597a0f5686f774273b74f676", complete: true, failed: true },
        ],
        taskObjectivesProgress: [{ id: "60f028ca86abc00cdc03ab89", complete: false, count: 9 }],
        playerLevel: 31,
        pmcFaction: "BEAR",
      },
      meta: { self: "x" },
    });
    const user = await open();
    await screen.findByText("Import from TarkovTracker");
    expect(load).not.toHaveBeenCalled();
    await importWith(user);
    expect(
      await screen.findByText(
        "Imported: level 31, 1 of 107 quests finished, 1 in progress and 1 failed.",
      ),
    ).toBeVisible();
    expect(quests()).toEqual({
      faction: "BEAR",
      done: ["big-customer"],
      failed: ["chemical-part-4"],
      active: ["crisis"],
      progress: { "60f028f85caf08029e0d6277": 9 },
    });
  });

  it("keeps what the player changed while it was on its way", async () => {
    const { snapshot } = await capturedBuilderData();
    const quest = snapshot.tasks[0]!;
    let arrive: (r: Response) => void = () => undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => (arrive = resolve))),
    );
    setPlayerProfile(LL2_PROFILE);
    setQuestProgress({ ...QUESTS, active: [quest.normalizedName] });
    const user = await open();
    await importWith(user);
    await user.click(group("Mechanic's level").getByRole("radio", { name: "LL4" }));
    // The Quests page, in another tab.
    const { done: _, ...log } = QUESTS;
    localStorage.setItem(
      "tg:quest-log",
      JSON.stringify({ version: 1, ...log, active: [quest.normalizedName, "crisis"] }),
    );
    arrive(
      new Response(
        JSON.stringify({
          data: {
            tasksProgress: [{ id: quest.id, complete: true }],
            taskObjectivesProgress: [],
            playerLevel: 31,
            pmcFaction: "BEAR",
          },
          meta: { self: "x" },
        }),
        { status: 200 },
      ),
    );
    await screen.findByText(/^Imported: level 31/);
    expect(stored()).toMatchObject({ level: 31, traders: { mechanic: 4, prapor: 2 } });
    expect(quests()).toEqual({
      ...QUESTS,
      active: ["crisis"],
      done: ["debut", quest.normalizedName],
    });
  });

  describe("with a hideout in it", () => {
    const WIRES = "5c06779c86f77426e00dd782";
    const GENERATOR = "5d3b396e33c48f02b81cd9f3";
    const progression = (modules: object[], parts: object[] = []) => ({
      data: {
        tasksProgress: [],
        taskObjectivesProgress: [],
        hideoutModulesProgress: modules,
        hideoutPartsProgress: parts,
        playerLevel: 31,
        pmcFaction: "USEC",
      },
    });
    const SAID = "Imported: level 31, 0 of 108 quests finished and 0 in progress.";

    it("adds it to the player's", async () => {
      setHideoutLog({ version: 1, levels: { vents: 1 }, items: { [WIRES]: 2 } });
      answer(
        200,
        progression(
          [{ id: `${GENERATOR}-1`, complete: true }],
          [{ id: `${GENERATOR}-2-4`, complete: false, count: 6 }],
        ),
      );
      const user = await open();
      await importWith(user);
      expect(
        await screen.findByText(`${SAID} Your hideout levels came in too: 1 station built.`),
      ).toBeVisible();
      expect(hideout()).toEqual({
        version: 1,
        levels: { generator: 1, security: 1, vents: 1 },
        items: { [WIRES]: 6 },
      });
    });

    it("says so when it is only items", async () => {
      answer(200, progression([], [{ id: `${GENERATOR}-2-4`, complete: true }]));
      const user = await open();
      await importWith(user);
      expect(
        await screen.findByText(`${SAID} Your hideout’s item counts came in too.`),
      ).toBeVisible();
      expect(hideout().items).toEqual({ [WIRES]: 15 });
    });

    it("imports the rest when the hideout data doesn't load, and says what it left out", async () => {
      setHideoutLog(HIDEOUT);
      answer(200, progression([{ id: `${GENERATOR}-1`, complete: true }]));
      const user = await open({ ...builderData, hideout: () => Promise.reject(new Error("404")) });
      await importWith(user);
      expect(await screen.findByText(/your hideout wasn’t imported/)).toHaveTextContent(SAID);
      expect(stored()).toMatchObject({ level: 31 });
      expect(hideout()).toEqual(HIDEOUT);
    });
  });

  it("asks for the token again when it is refused, and to try again when it isn't", async () => {
    answer(401);
    const user = await open();
    await importWith(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("didn’t accept that token");
    answer(429);
    await importWith(user);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("is busy"));
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(stored()).toBeNull();
  });
});

describe("backup files", () => {
  const upload = (user: ReturnType<typeof userEvent.setup>, text: string) =>
    user.upload(screen.getByLabelText("Backup file"), new File([text], "backup.json"));

  it("saves the profile and every build to a file", async () => {
    setTestProfile(LL2_PROFILE);
    saveTestBuild({ weaponId: M4A1, name: "Night M4" });
    let saved: Blob | undefined;
    vi.stubGlobal(
      "URL",
      Object.assign(URL, {
        createObjectURL: (blob: Blob) => ((saved = blob), "blob:x"),
        revokeObjectURL: () => undefined,
      }),
    );
    let name = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      name = this.download;
    });
    const user = await open();
    await user.click(screen.getByRole("button", { name: "Save a backup file" }));
    expect(name).toMatch(/^tarkovgunsmith-backup-\d{4}-\d\d-\d\d\.json$/);
    const reader = new FileReader();
    const text = await new Promise<string>((resolve) => {
      reader.onload = () => resolve(reader.result as string);
      reader.readAsText(saved!);
    });
    expect(readBackup(text)).toMatchObject({
      profile: LL2_PROFILE,
      builds: [{ id: "mine", build: { name: "Night M4" } }],
    });
    expect(screen.getByText("Saved your profile and 1 build.")).toBeInTheDocument();
  });

  it("says what a file leaves out", async () => {
    vi.stubGlobal(
      "URL",
      Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }),
    );
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const user = await open();
    const save = screen.getByRole("button", { name: "Save a backup file" });
    await user.click(save);
    expect(screen.getByText(/^The file is empty/)).toBeInTheDocument();
    localStorage.setItem("tg:build:later", "{");
    saveTestBuild({ weaponId: M4A1 });
    await user.click(save);
    expect(
      screen.getByText(/^Saved 1 build\. 1 build here can’t be read .* so it isn’t in the file\./),
    ).toBeInTheDocument();
  });

  it("adds a file's builds, and asks before it replaces the profile", async () => {
    saveTestBuild({ weaponId: M4A1, name: "From the file" }, "a");
    const file = writeBackup({ ...LL2_PROFILE, level: 40 });
    localStorage.clear();
    setTestProfile(LL2_PROFILE);
    const user = await open();
    await upload(user, file);
    expect(await screen.findByText("Added 1 build.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "1 build" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/level 40, traders LL2/);
    expect(stored()).toMatchObject({ level: 26 });
    await user.click(screen.getByRole("button", { name: "Keep mine" }));
    expect(stored()).toMatchObject({ level: 26 });

    await upload(user, file);
    expect(
      await screen.findByText("No builds were added. 1 build was already here."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Use the file’s profile" }));
    expect(stored()).toMatchObject({ level: 40 });
  });

  it("warns when the quests here can't be read, so aren't in the file", async () => {
    vi.stubGlobal(
      "URL",
      Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }),
    );
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    setTestProfile(LL2_PROFILE);
    localStorage.setItem("tg:quest-log", '{"version":2}');
    const user = await open();
    await user.click(screen.getByRole("button", { name: "Save a backup file" }));
    expect(
      screen.getByText(
        /^Saved your profile\. Your quest list here can’t be read .* isn’t in the file/,
      ),
    ).toBeInTheDocument();
  });

  it("states both counts when an old file has finished quests, and says when yours stay", async () => {
    const old = (completedQuests: string[]) =>
      JSON.stringify({
        tarkovGunsmithBackup: 1,
        profile: { ...LL2_PROFILE, level: 40, completedQuests },
        builds: [],
      });
    setPlayerProfile(LL2_PROFILE);
    setQuestProgress(QUESTS);
    const user = await open();
    await upload(user, old(["crisis", "debut"]));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "It has 2 finished quests, and you have 1.",
    );
    await upload(user, old([]));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Your quests stay."));
  });

  it("asks before a file's quests replace the player's, and takes them when there are none", async () => {
    setPlayerProfile(LL2_PROFILE);
    setQuestProgress(QUESTS);
    const file = writeBackup({ ...LL2_PROFILE, completedQuests: ["debut"] });
    const mine: QuestProgress = { ...QUESTS, active: ["the-survivalist-path-thrifty"] };
    setQuestProgress(mine);
    const user = await open();
    await upload(user, file);
    const question = await screen.findByText(
      "The file also has 2 quests under way and 1 finished. You have 1 quest under way and 1 finished. Use the file’s quests in place of yours?",
    );
    expect(quests()).toEqual(mine);
    await user.click(screen.getByRole("button", { name: "Keep mine" }));
    expect(question).not.toBeInTheDocument();
    expect(quests()).toEqual(mine);
    await upload(user, file);
    await user.click(await screen.findByRole("button", { name: "Use the file’s quests" }));
    expect(quests()).toEqual(QUESTS);
    expect(screen.getByText("Your quests are now the file’s.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Remove my profile" }));
    await user.click(screen.getByRole("button", { name: "Remove my profile" }));
    await upload(user, file);
    await waitFor(() => expect(quests()).toEqual(QUESTS));
    expect(
      screen.getByText(
        "Loaded your profile and your quests: 2 quests under way and 1 finished. There are no builds in the file.",
      ),
    ).toBeInTheDocument();
  });

  it("takes the file's profile when there is none here, and refuses another file", async () => {
    const user = await open();
    await upload(user, writeBackup(LL2_PROFILE));
    expect(
      await screen.findByText("Loaded your profile. There are no builds in the file."),
    ).toBeInTheDocument();
    expect(stored()).toEqual(LL2_PROFILE);
    await upload(user, "{}");
    expect(await screen.findByText("That isn’t a backup file from this site.")).toBeInTheDocument();
  });

  it("takes a file's hideout when there is none here, and asks when there is", async () => {
    setHideoutLog(HIDEOUT);
    const file = writeBackup(null);
    clearPlayerProfile();
    const user = await open();
    await upload(user, file);
    expect(
      await screen.findByText("Loaded your hideout. There are no builds in the file."),
    ).toBeInTheDocument();
    expect(hideout()).toEqual(HIDEOUT);

    const mine: HideoutLog = { version: 1, levels: { vents: 2 }, items: {} };
    act(() => setHideoutLog(mine));
    await upload(user, file);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The file also has a hideout: 4 station levels built and 8 items put aside. Yours has 2 station levels built and no items put aside. Use the file’s hideout in place of yours?",
    );
    expect(hideout()).toEqual(mine);
    await user.click(screen.getByRole("button", { name: "Keep mine" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(hideout()).toEqual(mine);
    await upload(user, file);
    await user.click(await screen.findByRole("button", { name: "Use the file’s hideout" }));
    expect(hideout()).toEqual(HIDEOUT);
    expect(screen.getByText("Your hideout is now the file’s.")).toBeInTheDocument();
  });

  it("asks about a file's hideout after its profile, whatever the answer", async () => {
    setHideoutLog(HIDEOUT);
    const file = writeBackup({ ...LL2_PROFILE, level: 40 });
    setTestProfile(LL2_PROFILE);
    const mine: HideoutLog = { version: 1, levels: { vents: 1 }, items: {} };
    setHideoutLog(mine);
    const user = await open();
    await upload(user, file);
    await user.click(await screen.findByRole("button", { name: "Use the file’s profile" }));
    expect(stored()).toMatchObject({ level: 40 });
    expect(hideout()).toEqual(mine);
    await user.click(screen.getByRole("button", { name: "Use the file’s hideout" }));
    expect(hideout()).toEqual(HIDEOUT);
  });

  it("says the file has this page's changes when a later version's are stored", async () => {
    vi.stubGlobal(
      "URL",
      Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }),
    );
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const keep = "Don’t clear this browser’s data if you want to keep it.";
    localStorage.setItem("tg:hideout", '{"version":2}');
    const user = await open();
    const save = screen.getByRole("button", { name: "Save a backup file" });
    act(() => setHideoutLog(HIDEOUT));
    await user.click(save);
    expect(
      screen.getByText(
        `Saved your hideout. The hideout in the file is only what you set on this page: the one stored here can’t be read by this version of the site. ${keep}`,
      ),
    ).toBeInTheDocument();

    act(() => clearPlayerProfile());
    localStorage.setItem("tg:quest-log", '{"version":2}');
    act(() => setPlayerProfile({ ...LL2_PROFILE, completedQuests: ["debut"] }));
    // The finished quests are the profile's, and none of the stored list is in the file.
    await user.click(save);
    expect(
      screen.getByText(
        `Saved your profile. Your quest list here can’t be read by this version of the site, so it isn’t in the file. ${keep}`,
      ),
    ).toBeInTheDocument();
    act(() => setQuestProgress({ ...quests(), active: ["crisis"] }));
    await user.click(save);
    expect(
      screen.getByText(
        `Saved your profile and your quests. The quest list in the file is only what you set on this page: the one stored here can’t be read by this version of the site. ${keep}`,
      ),
    ).toBeInTheDocument();
  });

  it("says when a hideout can't be read, here or in a file", async () => {
    vi.stubGlobal(
      "URL",
      Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: () => undefined }),
    );
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    setQuestProgress(QUESTS);
    setHideoutLog(HIDEOUT);
    const user = await open();
    const save = screen.getByRole("button", { name: "Save a backup file" });
    await user.click(save);
    expect(screen.getByText("Saved your quests and your hideout.")).toBeInTheDocument();
    localStorage.setItem("tg:hideout", '{"version":2}');
    await user.click(save);
    expect(
      screen.getByText(/^Saved your quests\. Your hideout here can’t be read .* isn’t in the file/),
    ).toBeInTheDocument();
    await upload(
      user,
      JSON.stringify({
        tarkovGunsmithBackup: 1,
        profile: null,
        hideout: { version: 2 },
        builds: [],
      }),
    );
    expect(
      await screen.findByText(
        /The hideout in the file can’t be read by this version of the site\./,
      ),
    ).toBeInTheDocument();
  });
});
