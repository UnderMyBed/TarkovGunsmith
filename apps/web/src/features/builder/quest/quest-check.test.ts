import { describe, expect, it } from "vitest";
import type { WeaponSpec } from "@tarkov/ballistics";
import type { GunsmithQuest, PlayerProfile, QuestBuild } from "@tarkov/data";
import { LL2_PROFILE } from "../../../test/m4a1-24.js";
import {
  isDone,
  questChecks,
  questOpening,
  questReminder,
  questsFor,
  type QuestSubject,
} from "./quest-check.js";

const spec = (over: Partial<WeaponSpec> = {}) =>
  ({
    ergonomics: 69.2,
    verticalRecoil: 68.8,
    horizontalRecoil: 197.7,
    weight: 5.37,
    sightingRange: 800,
    ...over,
  }) as WeaponSpec;
const subject = (over: Partial<QuestSubject> = {}): QuestSubject => ({
  spec: spec(),
  partIds: new Set(["can", "grip"]),
  magazine: 60,
  ...over,
});
const BUILD: QuestBuild = {
  weaponId: "m4",
  parts: ["grip", "rail"],
  partTypes: ["silencers", "gone"],
  limits: [
    { stat: "durability", compare: ">=", value: 60 },
    { stat: "effectiveDistance", compare: ">=", value: 800 },
    { stat: "ergonomics", compare: ">=", value: 37 },
    { stat: "height", compare: "<=", value: 1 },
    { stat: "magazineCapacity", compare: ">=", value: 60 },
    { stat: "recoil", compare: "<=", value: 300 },
    { stat: "weight", compare: "<=", value: 3.8 },
  ],
};
const TYPES = { silencers: { name: "Silencer", partIds: ["can", "other-can"] } };
const check = (build: QuestBuild, s: QuestSubject) =>
  questChecks(build, s, TYPES, (id) => id.toUpperCase()).map(
    (c) => `${c.passes ? "✓" : "✕"} ${c.label} | ${c.wanted} | ${c.value}`,
  );
const limited = (
  stat: "weight" | "ergonomics" | "magazineCapacity",
  compare: ">=" | "<=",
  value: number,
) =>
  ({ ...BUILD, parts: [], partTypes: [], limits: [{ stat, compare, value }] }) satisfies QuestBuild;

describe("questChecks", () => {
  it("answers every rule the build's parts and figures can", () => {
    expect(check(BUILD, subject())).toEqual([
      "✓ Sound suppressor | Any | Fitted",
      "✕ Part | Any | Missing",
      "✓ GRIP | This exact part | Fitted",
      "✕ RAIL | This exact part | Missing",
      "✓ Magazine | 60 rounds or more | 60 rounds",
      "✓ Ergonomics | 37 or more | 69.2",
      "✓ Total recoil | 300 or less | 266.5",
      "✓ Sight range | 800 m or more | 800 m",
      "✕ Weight | 3.8 kg or less | 5.37 kg",
    ]);
  });
  it("does not round a near miss into a pass", () => {
    const heavy = subject({ spec: spec({ weight: 3.803 }) });
    expect(check(limited("weight", "<=", 3.8), heavy)).toEqual([
      "✕ Weight | 3.8 kg or less | 3.803 kg",
    ]);
    const stiff = subject({ spec: spec({ ergonomics: 36.96 }) });
    expect(check(limited("ergonomics", ">=", 37), stiff)).toEqual([
      "✕ Ergonomics | 37 or more | 36.96",
    ]);
  });
  it("passes a sum that is only off by how computers add decimals", () => {
    const exact = subject({ spec: spec({ ergonomics: 36.99999999999999 }) });
    expect(check(limited("ergonomics", ">=", 37), exact)).toEqual([
      "✓ Ergonomics | 37 or more | 37",
    ]);
  });
  it("wants a magazine on the gun even for a most", () => {
    const none = subject({ magazine: null });
    expect(check(limited("magazineCapacity", "<=", 5), none)).toEqual([
      "✕ Magazine | 5 rounds or less | None",
    ]);
  });
  it("leaves to the game what it cannot see", () => {
    expect(questReminder(BUILD)).toBe(
      "durability (60 or more) and height in your stash (1 cell or less)",
    );
    expect(questReminder(limited("weight", "<=", 1))).toBeNull();
  });
});

const quest = (over: Partial<GunsmithQuest> = {}): GunsmithQuest => ({
  name: "Gunsmith",
  normalizedName: "gunsmith",
  trader: "mechanic",
  faction: null,
  minPlayerLevel: 30,
  traderLevels: [{ trader: "mechanic", level: 3 }],
  after: [{ quest: "before", active: false }],
  hiddenGate: false,
  builds: [BUILD, { ...BUILD, weaponId: "mp5" }],
  ...over,
});
const profile = (over: Partial<PlayerProfile> = {}): PlayerProfile => ({
  ...LL2_PROFILE,
  mode: "advanced",
  level: 26,
  completedQuests: [],
  ...over,
});
const name = (id: string) => (id === "before" ? "The First One" : undefined);
const opening = (q: GunsmithQuest, gate: PlayerProfile | null) => questOpening(q, gate, name);
const READY = " You can get the build ready now.";

describe("questOpening", () => {
  it("names only what the player still has to reach", () => {
    expect(opening(quest(), profile())).toEqual({
      text: `You get this quest at Mechanic LL3 and level 30, once you finish The First One.${READY}`,
      waiting: true,
    });
    const nearly = profile({
      level: 30,
      traders: { ...LL2_PROFILE.traders, mechanic: 3 },
      completedQuests: [],
    });
    expect(opening(quest(), nearly).text).toBe(
      `You get this quest once you finish The First One.${READY}`,
    );
    expect(opening(quest(), { ...nearly, completedQuests: ["before"] })).toEqual({
      text: "You can take this quest now.",
      waiting: false,
    });
    expect(opening(quest(), { ...nearly, completedQuests: ["gunsmith"] }).text).toBe(
      "You’ve done this quest.",
    );
  });
  it("does not say a quest is open to a side that never gets it", () => {
    const usec = quest({ faction: "USEC", traderLevels: [], after: [], minPlayerLevel: 0 });
    expect(opening(usec, profile()).text).toBe(
      "You can take this quest now. Only USEC players get it.",
    );
  });
  it("claims nothing a basic profile, or none, does not know", () => {
    const basic = profile({
      mode: "basic",
      level: 30,
      traders: { ...LL2_PROFILE.traders, mechanic: 3 },
    });
    expect(opening(quest(), basic)).toEqual({
      text: "You get this quest once you finish The First One.",
      waiting: false,
    });
    expect(isDone(quest(), { ...basic, completedQuests: ["gunsmith"] })).toBe(false);
    expect(opening(quest(), null)).toEqual({
      text: "You get this quest at Mechanic LL3 and level 30, once you finish The First One.",
      waiting: false,
    });
  });
  it("says so when upstream hides what opens it, or the quest before only has to be taken", () => {
    expect(opening(quest({ hiddenGate: true }), profile()).text).toBe(
      "The game data doesn’t say when this quest opens.",
    );
    const active = quest({
      traderLevels: [],
      minPlayerLevel: 0,
      after: [{ quest: "unknown", active: true }],
    });
    expect(opening(active, null).text).toBe(
      "You get this quest once you’ve taken an earlier quest.",
    );
  });
});

describe("questsFor", () => {
  it("finds each quest that asks for the gun, with the build it asks of it", () => {
    const [ask, ...rest] = questsFor([quest(), quest({ builds: [] })], "mp5");
    expect(ask?.build.weaponId).toBe("mp5");
    expect(rest).toEqual([]);
  });
});
