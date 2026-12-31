import { describe, expect, it } from "vitest";
import { fixtureSnapshot } from "../__test-utils__/fixture-snapshot.js";
import { DEFAULT_PROFILE } from "../build-schema.js";
import { snapshotPartsById, snapshotWeaponTree } from "../snapshot/views.js";
import { need, settle, toBuildPayload, type BuildContext, type BuildState } from "./reducer.js";

const M4A1 = "5447a9cd4bdc2dbd208b4567";
const PM = "5448bd6b4bdc2dfc2f8b4569";
const HANDGUARD_ID = "5ae30db85acfc408fb139a05";
const COLT_A2_GRIP = "55d4b9964bdc2d1d4e8b456e";
const STANAG_MAG = "55d4887d4bdc2d962f8b4570";
const BOGUS = "000000000000000000000000";

const HANDGUARD = "mod_reciever/mod_handguard";

async function m4a1(): Promise<{ ctx: BuildContext; carbine: Record<string, string> }> {
  const { snapshot } = await fixtureSnapshot();
  return {
    ctx: { tree: snapshotWeaponTree(snapshot, M4A1), parts: snapshotPartsById(snapshot) },
    carbine: { ...snapshot.presets[M4A1]![0]!.attachments },
  };
}

const state = (attachments: Record<string, string>, orphaned: string[] = []): BuildState => ({
  weaponId: M4A1,
  attachments,
  orphaned,
});

describe("settle", () => {
  it("moves a handguard saved with no upper to orphaned, keeping earlier orphans once", async () => {
    const { ctx } = await m4a1();
    const saved = state({ [HANDGUARD]: HANDGUARD_ID, mod_pistol_grip: COLT_A2_GRIP }, [
      HANDGUARD_ID,
      BOGUS,
    ]);
    const loaded = settle(saved, saved.attachments, ctx);
    expect(loaded).toEqual(state({ mod_pistol_grip: COLT_A2_GRIP }, [HANDGUARD_ID, BOGUS]));
  });

  it("orphans an id the game data does not hold and a part its slot does not take", async () => {
    const { ctx } = await m4a1();
    const saved = state({ mod_stock: BOGUS, mod_pistol_grip: STANAG_MAG });
    expect(settle(saved, saved.attachments, ctx)).toEqual(state({}, [STANAG_MAG, BOGUS]));
  });
});

describe("need", () => {
  it("throws without the weapon's tree, or with another weapon's", async () => {
    const { ctx } = await m4a1();
    expect(need(ctx, M4A1)).toBe(ctx);
    expect(() => need(null, M4A1)).toThrow(/No slot tree for weapon/);
    expect(() => need(ctx, PM)).toThrow(PM);
  });
});

describe("toBuildPayload", () => {
  it("writes a current-version build, trimming the name and leaving blanks out", () => {
    expect(
      toBuildPayload(state({ mod_pistol_grip: COLT_A2_GRIP }, [BOGUS]), {
        name: "  Budget M4  ",
        description: "   ",
        profile: DEFAULT_PROFILE,
        createdAt: "2026-10-16T00:00:00.000Z",
      }),
    ).toEqual({
      version: 6,
      weaponId: M4A1,
      attachments: { mod_pistol_grip: COLT_A2_GRIP },
      orphaned: [BOGUS],
      createdAt: "2026-10-16T00:00:00.000Z",
      name: "Budget M4",
      profileSnapshot: DEFAULT_PROFILE,
    });
  });

  it("stamps the time of writing, with no name, description or profile", () => {
    const payload = toBuildPayload(state({}), { description: "Notes" });
    const { createdAt, ...rest } = payload;
    expect(rest).toEqual({
      version: 6,
      weaponId: M4A1,
      attachments: {},
      orphaned: [],
      description: "Notes",
    });
    expect(Number.isNaN(Date.parse(createdAt))).toBe(false);
    expect(toBuildPayload(state({})).name).toBeUndefined();
  });
});
