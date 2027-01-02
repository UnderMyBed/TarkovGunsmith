// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearPlayerProfile,
  EMPTY_HIDEOUT_LOG,
  readHideoutLog,
  readPlayerProfile,
  readQuestProgress,
  setHideoutLog,
  setPlayerProfile,
  setQuestProgress,
  type HideoutLog,
  type QuestProgress,
} from "@tarkov/data";
import { LL2_PROFILE } from "../../test/m4a1-24.js";
import { addBuilds, readBackup, takeProgress, replaceProgress, writeBackup } from "./backup.js";
import { takeHideout } from "./hideout-backup.js";
import { readSavedBuilds, saveEdit, type BuildEdit } from "./saved-builds.js";

const edit = (name: string, more: Partial<BuildEdit> = {}): BuildEdit => ({
  weaponId: "w-m4a1",
  attachments: { a: "1", b: "2" },
  orphaned: [],
  name,
  description: "",
  locked: ["a"],
  aside: [{ path: "c", itemId: "3", under: {} }],
  bought: null,
  ...more,
});
const names = () =>
  readSavedBuilds()
    .builds.map((b) => ("name" in b.build ? b.build.name : undefined))
    .sort();

beforeEach(() => {
  clearPlayerProfile();
  localStorage.clear();
});

describe("a backup file", () => {
  it("brings the profile and every build back to an empty browser", () => {
    saveEdit("one", edit("One"), 1);
    saveEdit("two", edit("Two"), 2);
    const before = readSavedBuilds();
    const file = writeBackup(LL2_PROFILE);

    localStorage.clear();
    const backup = readBackup(file)!;
    expect(backup).toMatchObject({ profile: LL2_PROFILE, unreadable: 0 });
    expect(addBuilds(backup.builds)).toEqual({ added: 2, same: 0, refused: 0 });
    expect(readSavedBuilds()).toEqual(before);
  });

  it("says nothing about a profile when there was none", () => {
    expect(readBackup(writeBackup(null))).toEqual({
      profile: null,
      quests: null,
      questsUnreadable: false,
      hideout: null,
      hideoutUnreadable: false,
      builds: [],
      unreadable: 0,
    });
  });

  it("adds a build that differs beside the one here, once", () => {
    saveEdit("one", edit("Before"));
    const { builds } = readBackup(writeBackup(null))!;
    // The same build saved again later is still the same build.
    saveEdit("one", edit("Before", { attachments: { b: "2", a: "1" } }), 99);
    expect(addBuilds(builds)).toEqual({ added: 0, same: 1, refused: 0 });

    saveEdit("one", edit("After"));
    expect(addBuilds(builds)).toEqual({ added: 1, same: 0, refused: 0 });
    expect(addBuilds(builds)).toEqual({ added: 0, same: 1, refused: 0 });
    expect(names()).toEqual(["After", "Before"]);
  });

  it("counts builds the browser refuses to store", () => {
    saveEdit("one", edit("One"));
    const { builds } = readBackup(writeBackup(null))!;
    localStorage.clear();
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(addBuilds(builds)).toEqual({ added: 0, same: 0, refused: 1 });
    setItem.mockRestore();
  });

  it("adds a build whose tray is too long once, and refuses one with no real date", () => {
    saveEdit("one", edit("One"));
    const file = JSON.parse(writeBackup(null)) as { builds: Record<string, unknown>[] };
    const [one] = file.builds;
    localStorage.clear();
    const aside = Array.from({ length: 900 }, () => ({
      path: "p".repeat(100),
      itemId: "i",
      under: {},
    }));
    file.builds = [
      { ...one, aside },
      { ...one, id: "never", updatedAt: 1e300 },
    ];
    const { builds, unreadable } = readBackup(JSON.stringify(file))!;
    expect(unreadable).toBe(1);
    expect(addBuilds(builds)).toEqual({ added: 1, same: 0, refused: 0 });
    expect(addBuilds(builds)).toEqual({ added: 0, same: 1, refused: 0 });
    expect(readSavedBuilds()).toMatchObject({ builds: [{ id: "one" }], unreadable: 0 });
  });

  it("reads what it can of a file, and refuses one that isn't a backup", () => {
    saveEdit("one", edit("One"));
    const file = JSON.parse(writeBackup(null)) as { builds: object[] };
    file.builds.push({ id: "later", saved: 2 });
    expect(readBackup(JSON.stringify(file))).toMatchObject({
      unreadable: 1,
      builds: [{ id: "one" }],
    });
    for (const text of ["", "{}", "[1]", '{"tarkovGunsmithBackup":2}']) {
      expect(readBackup(text)).toBeNull();
    }
  });
});

describe("the player's progress in a backup file", () => {
  const FILE: QuestProgress = {
    faction: "BEAR",
    active: ["debut", "shortage"],
    failed: ["chemical-part-4"],
    progress: { "59689eb886f7740d137ebfc3": 2 },
    done: ["first-in-line"],
  };
  const MINE: QuestProgress = {
    faction: "USEC",
    active: ["crisis"],
    failed: [],
    progress: { "60f028f85caf08029e0d6277": 9 },
    done: ["first-in-line", "the-survivalist-path-thrifty"],
  };
  const progress = () => readQuestProgress().progress;
  const level = () => readPlayerProfile().profile.level;

  /** A file written by a browser with these, leaving this one empty. */
  function fileOf(profile: typeof LL2_PROFILE | null, quests: QuestProgress | null) {
    if (profile) setPlayerProfile(profile);
    if (quests) setQuestProgress(quests);
    const here = readPlayerProfile();
    const text = writeBackup(here.hasProfile ? here.profile : null);
    clearPlayerProfile();
    return readBackup(text)!;
  }

  it("comes back whole to an empty browser, with a profile or without", () => {
    const file = fileOf(LL2_PROFILE, FILE);
    expect(takeProgress(file).offer).toBeNull();
    expect(progress()).toEqual(FILE);
    expect(level()).toBe(26);

    clearPlayerProfile();
    const without = fileOf(null, FILE);
    expect(takeProgress(without).offer).toBeNull();
    expect(progress()).toEqual(FILE);
    expect(readPlayerProfile().hasProfile).toBe(false);
  });

  it("asks nothing when the same is already here", () => {
    const file = fileOf(LL2_PROFILE, FILE);
    takeProgress(file);
    expect(takeProgress(file).offer).toBeNull();
  });

  it("changes nothing of the player's until they say so, then takes the file's", () => {
    const file = fileOf({ ...LL2_PROFILE, level: 40 }, FILE);
    setPlayerProfile(LL2_PROFILE);
    setQuestProgress(MINE);
    const offer = takeProgress(file).offer!;
    expect(offer).toMatchObject({ profile: { level: 40 }, quests: FILE });
    expect(progress()).toEqual(MINE);
    expect(level()).toBe(26);
    replaceProgress(offer);
    expect(progress()).toEqual(FILE);
    expect(level()).toBe(40);
  });

  it("offers only the quests when the profiles match", () => {
    const file = fileOf(LL2_PROFILE, { ...FILE, done: MINE.done });
    setPlayerProfile(LL2_PROFILE);
    setQuestProgress(MINE);
    const offer = takeProgress(file).offer!;
    expect(offer.profile).toBeNull();
    replaceProgress(offer);
    expect(progress()).toEqual({ ...FILE, done: MINE.done });
    expect(level()).toBe(26);
  });

  it("gives a player with no profile the file's, keeping the quests they have", () => {
    const file = fileOf(LL2_PROFILE, { ...FILE, done: ["crisis", "textile-part-1-bear"] });
    setQuestProgress(MINE);
    const { offer, took } = takeProgress(file);
    expect(level()).toBe(26);
    // What the file has finished is finished, here too.
    expect(progress()).toEqual({
      ...MINE,
      active: [],
      done: ["crisis", "textile-part-1-bear", ...MINE.done],
    });
    expect(took).toEqual({ profile: true, quests: true });
    expect(offer).toMatchObject({
      profile: null,
      quests: { active: FILE.active, failed: FILE.failed },
    });
  });
  it("loads a file from before it held quests, and keeps the player's", () => {
    const old = JSON.stringify({
      tarkovGunsmithBackup: 1,
      savedAt: "2026-12-01T00:00:00.000Z",
      profile: { ...LL2_PROFILE, level: 40, completedQuests: ["crisis"] },
      builds: [],
    });
    const file = readBackup(old)!;
    expect(file).toMatchObject({ quests: null, questsUnreadable: false });
    setPlayerProfile(LL2_PROFILE);
    setQuestProgress(MINE);
    replaceProgress(takeProgress(file).offer!);
    expect(progress()).toEqual({ ...MINE, active: [], done: ["crisis"] });
    expect(level()).toBe(40);
  });

  it("finishes a quest on the player's list that an old file has finished", () => {
    const file = readBackup(
      JSON.stringify({
        tarkovGunsmithBackup: 1,
        profile: { ...LL2_PROFILE, completedQuests: ["crisis", "debut"] },
        builds: [],
      }),
    )!;
    setQuestProgress(MINE);
    expect(takeProgress(file)).toEqual({ took: { profile: true, quests: true }, offer: null });
    expect(progress()).toEqual({ ...MINE, active: [], done: ["crisis", "debut", ...MINE.done] });
  });

  it.each([
    ["absent", undefined],
    ["null", null],
    ["a later version's", { version: 2 }],
    ["empty", { version: 1 }],
  ])("keeps the player's quests when the file's are %s and it has none finished", (_, quests) => {
    const text = JSON.stringify({
      tarkovGunsmithBackup: 1,
      profile: { ...LL2_PROFILE, level: 40 },
      quests,
      builds: [],
    });
    setPlayerProfile(LL2_PROFILE);
    setQuestProgress(MINE);
    replaceProgress(takeProgress(readBackup(text)!).offer!);
    expect(level()).toBe(40);
    expect(progress()).toEqual(MINE);
    // Now the two differ in nothing the file has, so there is nothing to ask.
    expect(takeProgress(readBackup(text)!)).toEqual({
      took: { profile: false, quests: false },
      offer: null,
    });
  });

  it("says when a file's quests are of a later version, and reads the rest", () => {
    const text = writeBackup(LL2_PROFILE);
    const later = { ...(JSON.parse(text) as object), quests: { version: 2 } };
    expect(readBackup(JSON.stringify(later))).toMatchObject({
      profile: LL2_PROFILE,
      quests: null,
      questsUnreadable: true,
    });
  });

  it("says what it took", () => {
    const file = fileOf(LL2_PROFILE, FILE);
    expect(takeProgress(file).took).toEqual({ profile: true, quests: true });
    expect(takeProgress(file).took).toEqual({ profile: false, quests: false });
    clearPlayerProfile();
    const faction = fileOf(null, { ...FILE, active: [], failed: [], progress: {}, done: [] });
    expect(takeProgress(faction)).toMatchObject({ offer: null });
    expect(progress().faction).toBe("BEAR");
  });
});

describe("the player's hideout in a backup file", () => {
  const FILE: HideoutLog = {
    version: 1,
    levels: { generator: 2, vents: 1, security: 1, "a-station-no-data-has": 1 },
    items: { "5c06779c86f77426e00dd782": 6, "5d1b2fa286f77425227d1674:fir": 2 },
  };
  const MINE: HideoutLog = { version: 1, levels: { heating: 1 }, items: {} };

  function fileOf(hideout: HideoutLog) {
    setHideoutLog(hideout);
    const text = writeBackup(null);
    clearPlayerProfile();
    return readBackup(text)!;
  }
  const withHideout = (hideout: unknown) =>
    readBackup(JSON.stringify({ tarkovGunsmithBackup: 1, profile: null, hideout, builds: [] }))!;

  it("comes back whole to a browser with none", () => {
    const { hideout } = fileOf(FILE);
    expect(takeHideout(hideout)).toEqual({ took: true, offer: null });
    expect(readHideoutLog().log).toEqual(FILE);
    // The same again, in another order, is nothing to take or ask about.
    const again = { ...FILE, levels: Object.fromEntries(Object.entries(FILE.levels).reverse()) };
    expect(takeHideout(again)).toEqual({ took: false, offer: null });
  });

  it("changes nothing of the player's, and offers what differs", () => {
    const { hideout } = fileOf(FILE);
    setHideoutLog(MINE);
    expect(takeHideout(hideout)).toEqual({ took: false, offer: FILE });
    expect(readHideoutLog().log).toEqual(MINE);
  });

  it.each([
    ["absent", undefined, false],
    ["null", null, false],
    ["empty", EMPTY_HIDEOUT_LOG, false],
    ["a later version's", { version: 2 }, true],
  ])("keeps the player's when the file's is %s", (_, hideout, hideoutUnreadable) => {
    const file = withHideout(hideout);
    expect(file).toMatchObject({ hideout: null, hideoutUnreadable });
    setHideoutLog(MINE);
    expect(takeHideout(file.hideout)).toEqual({ took: false, offer: null });
    expect(readHideoutLog().log).toEqual(MINE);
  });
});
