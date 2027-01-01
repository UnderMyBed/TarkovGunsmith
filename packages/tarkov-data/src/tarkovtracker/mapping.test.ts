import { describe, expect, it } from "vitest";
import type { QuestProgress } from "../hooks/useQuestProgress.js";
import { mapProgression, mergeImport, type ImportQuest } from "./mapping.js";
import type { RawProgression } from "./types.js";
import rawFixture from "./__fixtures__/raw-progression.json" with { type: "json" };

// Real quests, with their steps as the quest data has them: a find and its hand-over are one.
const DEBUT = "5936d90786f7742b1420ba5b";
const SHORTAGE = "5967733e86f774602332fc84";
const CRISIS = "60e71c48c1bfa3050473b8e5";
const CHEMICAL = "597a0f5686f774273b74f676";
const TEXTILE_BEAR = "5e381b0286f77420e3417a74";
const QUESTS: readonly ImportQuest[] = [
  { id: DEBUT, slug: "debut", steps: [{ ids: ["5967379186f77463860dadd6"], count: 5 }] },
  {
    id: SHORTAGE,
    slug: "shortage",
    steps: [{ ids: ["5968edc086f77420d2328014", "59689eb886f7740d137ebfc3"], count: 3 }],
  },
  {
    id: CRISIS,
    slug: "crisis",
    steps: [
      { ids: ["60e8658571035f300c301ac6", "60e866c50cef122b414a156c"], count: 3 },
      { ids: ["60f028ca86abc00cdc03ab89", "60f028f85caf08029e0d6277"], count: 20 },
    ],
  },
  {
    id: CHEMICAL,
    slug: "chemical-part-4",
    steps: [
      { ids: ["5a3fbc9586f77459d52a16c4"], count: 1 },
      { ids: ["59b242ea86f7741e6e0e7a86"], count: 1 },
    ],
  },
  {
    id: TEXTILE_BEAR,
    slug: "textile-part-1-bear",
    steps: [{ ids: ["5e38261886f77429853af26c", "5e382fef86f7741e53790d40"], count: 5 }],
  },
];
type Part = Partial<RawProgression>;
const map = (part: Part) =>
  mapProgression({ ...(rawFixture as RawProgression), tasksProgress: [], ...part }, QUESTS);

describe("mapProgression", () => {
  it("reads finished and failed quests, whichever way a failed one is marked", () => {
    expect(
      map({
        tasksProgress: [
          { id: DEBUT, complete: true },
          { id: SHORTAGE, complete: true, failed: true },
          { id: CHEMICAL, complete: false, failed: true },
          { id: CRISIS, complete: false },
        ],
      }),
    ).toMatchObject({ done: ["debut"], failed: ["shortage", "chemical-part-4"], started: [] });
  });

  it("reads the faction, the level and what the level opens", () => {
    expect(map({ playerLevel: 19, pmcFaction: "BEAR" })).toMatchObject({
      level: 19,
      flea: false,
      faction: "BEAR",
    });
    expect(map({ playerLevel: 20 })).toMatchObject({ level: 20, flea: true });
    // TarkovTracker allows 0; a profile with it would not be read back.
    expect(map({ playerLevel: 0 }).level).toBe(1);
    expect(map({ playerLevel: 120 }).level).toBe(99);
  });

  it("skips what TarkovTracker marks invalid, and quests it has and the data doesn't", () => {
    expect(
      map({
        tasksProgress: [
          { id: TEXTILE_BEAR, complete: true, invalid: true },
          { id: SHORTAGE, complete: false, invalid: true },
          { id: "not-in-the-data", complete: true },
        ],
        taskObjectivesProgress: [
          { id: "5e382fef86f7741e53790d40", complete: true },
          { id: "59689eb886f7740d137ebfc3", complete: false, count: 2 },
          { id: "5967379186f77463860dadd6", complete: true, invalid: true },
          { id: "not-in-the-data", complete: true },
        ],
      }),
    ).toMatchObject({ done: [], failed: [], started: [], progress: {} });
  });

  it("reads step counts, as far as the step goes, and starts quests that have some", () => {
    expect(
      map({
        taskObjectivesProgress: [
          { id: "5967379186f77463860dadd6", complete: false, count: 2 },
          // Done, with the count missing.
          { id: "60e866c50cef122b414a156c", complete: true },
          { id: "60f028f85caf08029e0d6277", complete: false, count: 400 },
          { id: "59689eb886f7740d137ebfc3", complete: false, count: 0 },
          { id: "5a3fbc9586f77459d52a16c4", complete: false },
        ],
      }),
    ).toMatchObject({
      started: ["debut", "crisis"],
      progress: {
        "5967379186f77463860dadd6": 2,
        "60e866c50cef122b414a156c": 3,
        "60f028f85caf08029e0d6277": 20,
      },
    });
  });

  it("counts a find and hand-over step by whichever is further", () => {
    const further = (find: number, handed: number) =>
      map({
        taskObjectivesProgress: [
          { id: "60f028ca86abc00cdc03ab89", complete: find === 20, count: find },
          { id: "60f028f85caf08029e0d6277", complete: false, count: handed },
        ],
      }).progress;
    expect(further(7, 2)).toEqual({ "60f028f85caf08029e0d6277": 7 });
    expect(further(20, 2)).toEqual({ "60f028f85caf08029e0d6277": 20 });
  });

  it("doesn't start a finished or failed quest for its steps", () => {
    const { started, progress } = map({
      tasksProgress: [
        { id: DEBUT, complete: true },
        { id: CHEMICAL, complete: false, failed: true },
      ],
      taskObjectivesProgress: [
        { id: "5967379186f77463860dadd6", complete: true },
        { id: "59b242ea86f7741e6e0e7a86", complete: true },
      ],
    });
    expect(started).toEqual([]);
    expect(progress).toEqual({ "5967379186f77463860dadd6": 5, "59b242ea86f7741e6e0e7a86": 1 });
  });
});

describe("mergeImport", () => {
  const mine: QuestProgress = {
    faction: null,
    active: ["shortage", "crisis", "a-quest-no-data-has"],
    failed: ["debut"],
    progress: { "60f028f85caf08029e0d6277": 9, "a-step-no-data-has": 1 },
    done: ["chemical-part-4", "an-old-quest"],
  };
  const none = map({});

  it("changes nothing for an import with nothing in it, but the faction", () => {
    expect(mergeImport(mine, none, "resync")).toEqual({ ...mine, faction: "USEC" });
  });

  it("closes the player's quests it says are finished or failed, and adds the started", () => {
    const merged = mergeImport(
      mine,
      {
        ...none,
        done: ["shortage", "debut"],
        failed: ["chemical-part-4"],
        started: ["crisis", "x"],
      },
      "connect",
    );
    expect(merged).toMatchObject({
      active: ["crisis", "a-quest-no-data-has", "x"],
      failed: ["chemical-part-4"],
      done: ["an-old-quest", "shortage", "debut"],
    });
  });

  it("leaves a quest finished or failed here alone when TarkovTracker only has it started", () => {
    const merged = mergeImport(mine, { ...none, started: ["debut", "chemical-part-4"] }, "connect");
    expect(merged).toMatchObject({
      active: mine.active,
      failed: ["debut"],
      done: mine.done,
    });
  });

  it("keeps the further of two step counts", () => {
    const progress = { "60f028f85caf08029e0d6277": 4, "5967379186f77463860dadd6": 2 };
    expect(mergeImport(mine, { ...none, progress }, "connect").progress).toEqual({
      "60f028f85caf08029e0d6277": 9,
      "a-step-no-data-has": 1,
      "5967379186f77463860dadd6": 2,
    });
  });

  it("takes the faction with a new token, and keeps the player's own on a later import", () => {
    const bear = { ...mine, faction: "BEAR" as const };
    expect(mergeImport(bear, none, "connect").faction).toBe("USEC");
    expect(mergeImport(bear, none, "resync").faction).toBe("BEAR");
  });
});
