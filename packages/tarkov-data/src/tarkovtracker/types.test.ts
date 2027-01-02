import { describe, expect, it } from "vitest";
import { RawProgressionSchema } from "./types.js";
import envelope from "./__fixtures__/raw-progression.json" with { type: "json" };

const rawFixture = envelope.data;

describe("RawProgressionSchema", () => {
  it("accepts the fixture as valid", () => {
    expect(() => RawProgressionSchema.parse(rawFixture)).not.toThrow();
  });

  it("rejects a payload missing tasksProgress and points at the field path", () => {
    const bad = { ...(rawFixture as unknown as Record<string, unknown>) };
    delete bad.tasksProgress;
    const result = RawProgressionSchema.safeParse(bad);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path[0] === "tasksProgress")).toBe(true);
    }
  });

  it("takes an objective's count when there is one it can read", () => {
    const counts = [{ count: 4 }, {}, { count: null }, { count: "4" }];
    const parsed = RawProgressionSchema.parse({
      ...rawFixture,
      taskObjectivesProgress: counts.map((c) => ({ id: "o", complete: false, ...c })),
    });
    expect(parsed.taskObjectivesProgress.map((o) => o.count)).toEqual([
      4,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("needs only what an import uses", () => {
    const { tasksProgress, taskObjectivesProgress, playerLevel, pmcFaction } = rawFixture;
    const used = { tasksProgress, taskObjectivesProgress, playerLevel, pmcFaction };
    const none = { hideoutModulesProgress: [], hideoutPartsProgress: [] };
    expect(RawProgressionSchema.parse(used)).toEqual({ ...used, ...none });
    // The Unheard edition, and a hideout in a shape of its own.
    const odd = { ...used, gameEdition: 6, hideoutPartsProgress: null, displayName: null };
    expect(RawProgressionSchema.parse(odd)).toEqual({ ...used, ...none });
  });

  it("reads what it can of the hideout, and never fails for the rest", () => {
    const id = "5d3b396e33c48f02b81cd9f3-2";
    const parsed = RawProgressionSchema.parse({
      ...rawFixture,
      hideoutModulesProgress: [{ id, complete: true }, { id }, null, "x", { complete: true }],
      hideoutPartsProgress: [
        { id: `${id}-4`, complete: false, count: 6 },
        { id: `${id}-3`, complete: true },
        { id: `${id}-2`, complete: false, count: "6" },
        { id: 4, complete: true },
      ],
    });
    expect(parsed.hideoutModulesProgress).toEqual([{ id, complete: true }]);
    expect(parsed.hideoutPartsProgress).toEqual([
      { id: `${id}-4`, complete: false, count: 6 },
      { id: `${id}-3`, complete: true },
      { id: `${id}-2`, complete: false },
    ]);
  });
});
