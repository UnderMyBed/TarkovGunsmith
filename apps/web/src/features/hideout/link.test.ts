import { describe, expect, it } from "vitest";
import { FIRST_CHOICES, openLink, type HideoutChoices } from "./link.js";
import { craft, DESIGN_LEVELS, logOf, see } from "./testing.js";

const now: HideoutChoices = { ...FIRST_CHOICES, part: "levels", station: "workbench" };

describe("openLink", () => {
  it("changes nothing for a link that asks for nothing, or for what isn't there", () => {
    for (const link of [{}, { upgrade: "vents 9" }, { craft: "no-such-craft" }]) {
      expect(openLink(see(), link, now)).toEqual({ choices: now, chosen: null });
    }
  });

  it("opens an upgrade in the scope that was picked, where that has it", () => {
    for (const scope of ["next", "all", "vents 3"]) {
      expect(openLink(see(), { upgrade: "vents 3" }, { ...now, scope })).toEqual({
        choices: { ...now, part: "upgrades", scope },
        chosen: { kind: "upgrade", key: "vents 3" },
      });
    }
  });

  it("goes to a scope that has it otherwise", () => {
    const scopeFor = (upgrade: string, scope: string) =>
      openLink(see(), { upgrade }, { ...now, scope }).choices.scope;
    expect(scopeFor("illumination 3", "vents 3")).toBe("next");
    expect(scopeFor("intelligence-center 3", "next")).toBe("all");
  });

  it("opens an upgrade that is built, which no list has", () => {
    const view = see({ log: logOf(DESIGN_LEVELS) });
    expect(openLink(view, { upgrade: "vents 1" }, now)).toEqual({
      choices: { ...now, part: "upgrades" },
      chosen: { kind: "upgrade", key: "vents 1" },
    });
  });

  it("opens a craft at every station, with the player away for long enough", () => {
    const { crafts } = see().book.data;
    const long = crafts.find(({ seconds }) => seconds > 28_800)!;
    expect(openLink(see(), { craft: long.id }, { ...now, away: 3_600 })).toEqual({
      choices: { ...now, part: "crafts", away: 86_400, station: null },
      chosen: { kind: "craft", key: long.id, group: "" },
    });
    const one = craft("Bundle of wires");
    expect(openLink(see(), { craft: one.id }, now).choices.away).toBeGreaterThanOrEqual(
      Math.min(one.seconds, 86_400),
    );
  });
});
