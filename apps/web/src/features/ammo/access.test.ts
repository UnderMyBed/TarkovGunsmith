import { beforeAll, describe, expect, it } from "vitest";
import type { AmmoData, AmmoRound, AmmoSource, PlayerProfile } from "@tarkov/data";
import { C12, C556, C762, profileAt, roundNamed } from "../../test/ammo.js";
import { capturedAmmoData } from "../../test/captured-data.js";
import { questToDo, roundAccess, roundSources } from "./access.js";

let data: AmmoData;
beforeAll(async () => {
  data = await capturedAmmoData();
});

const m = (shortName: string, caliber = C556) => roundNamed(data, shortName, caliber);
const advanced = (profile: PlayerProfile, ...completedQuests: string[]): PlayerProfile => ({
  ...profile,
  mode: "advanced",
  completedQuests,
});
const only = (round: AmmoRound, kind: AmmoSource["kind"]): AmmoRound => ({
  ...round,
  sources: round.sources.filter((s) => s.kind === kind),
});
const reversed = (round: AmmoRound): AmmoRound => ({
  ...round,
  sources: [...round.sources].reverse(),
});

describe("roundAccess", () => {
  it("names the trader who sells it, at the level and price of the offer", () => {
    expect(roundAccess(m("FMJ"), profileAt(2))).toMatchObject({
      status: "buyable",
      text: "Peacekeeper LL2",
      priceRUB: 169,
      source: { kind: "cash", seller: "peacekeeper", level: 2 },
    });
  });

  it("checks each offer against its own trader's level", () => {
    const fmj = m("FMJ");
    expect(roundAccess(fmj, profileAt(4, { peacekeeper: 1 }))).toMatchObject({
      status: "locked",
      text: "Needs Peacekeeper LL2",
      priceRUB: 169,
      levelsShort: 1,
    });
    expect(roundAccess(fmj, profileAt(1, { peacekeeper: 2 })).status).toBe("buyable");
  });

  it("takes the cheapest open offer, whatever the order of the file", () => {
    const shell = m("Slug", C12); // Jaeger 74, Skier 81 and Peacekeeper 112, all at level 1
    for (const round of [shell, reversed(shell)]) {
      expect(roundAccess(round, profileAt(1)).text).toBe("Jaeger LL1");
    }
  });

  it("breaks a tie by price, then level, then trader name", () => {
    const [jaeger, skier] = m("7mm", C12).sources;
    const pick = (...sources: AmmoSource[]) =>
      [sources, [...sources].reverse()].map(
        (s) => roundAccess({ ...m("7mm", C12), sources: s }, profileAt(4)).text,
      );
    const same = { ...skier!, priceRUB: jaeger!.priceRUB };
    expect(pick(jaeger!, same)).toEqual(["Jaeger LL1", "Jaeger LL1"]);
    expect(pick({ ...jaeger!, level: 2 }, same)).toEqual(["Skier LL1", "Skier LL1"]);
    expect(pick({ ...jaeger!, priceRUB: null }, skier!)).toEqual(["Skier LL1", "Skier LL1"]);
  });

  it("names a trade you could make now before a trader you have yet to level", () => {
    const ps = m("PS", C762); // Prapor level 3 for cash after a quest, level 2 for a trade
    for (const round of [ps, reversed(ps)]) {
      expect(roundAccess(round, profileAt(2))).toMatchObject({
        status: "buyable",
        text: "Prapor LL2 trade",
        source: { kind: "barter", level: 2 },
      });
      expect(roundAccess(round, profileAt(1))).toMatchObject({
        status: "locked",
        text: "Needs Prapor LL3",
      });
      expect(roundAccess(round, profileAt(3)).text).toBe("Prapor LL3");
    }
  });

  it("offers a trade when no trader sells it for cash", () => {
    const ps = only(m("PS", C762), "barter");
    expect(roundAccess(ps, profileAt(2))).toMatchObject({
      status: "buyable",
      text: "Prapor LL2 trade",
    });
    expect(roundAccess(ps, profileAt(1))).toMatchObject({
      status: "locked",
      text: "Needs Prapor LL2, trade",
    });
  });

  it("names the locked offer fewest levels away", () => {
    const [jaeger, skier] = m("7mm", C12).sources;
    const round = {
      ...m("7mm", C12),
      sources: [
        { ...jaeger!, level: 3 },
        { ...skier!, level: 4 },
      ],
    };
    expect(roundAccess(round, profileAt(1)).text).toBe("Needs Jaeger LL3");
    expect(roundAccess(round, profileAt(1, { skier: 3 })).text).toBe("Needs Skier LL4");
  });

  it("assumes a quest is done in basic mode and wants it done in advanced mode", () => {
    const ps = only(m("PS", C762), "cash");
    const level3 = profileAt(3);
    expect(roundAccess(ps, level3)).toMatchObject({ status: "buyable", text: "Prapor LL3" });
    expect(roundAccess(ps, advanced(level3))).toMatchObject({
      status: "locked",
      text: "Needs the quest “The Punisher - Part 3”",
      levelsShort: 0,
    });
    const { normalizedName } = ps.sources[0]!.quest!;
    expect(roundAccess(ps, advanced(level3, normalizedName)).status).toBe("buyable");
    expect(roundAccess(ps, advanced(profileAt(2), normalizedName)).text).toBe("Needs Prapor LL3");
  });

  it("trades for a round whose cash offer waits on a quest", () => {
    expect(roundAccess(m("PS", C762), advanced(profileAt(3)))).toMatchObject({
      status: "buyable",
      text: "Prapor LL2 trade",
    });
  });

  it("says a trade waiting on a quest is a trade", () => {
    const [cash, barter] = m("PS", C762).sources;
    const round = { ...m("PS", C762), sources: [{ ...barter!, quest: cash!.quest }] };
    expect(roundAccess(round, advanced(profileAt(2))).text).toBe(
      "Needs the quest “The Punisher - Part 3”, trade",
    );
  });

  it("gives a craft after any trader, and never counts it as buyable", () => {
    expect(roundAccess(m("AP-20", C12), profileAt(4))).toMatchObject({
      status: "craft",
      text: "Craft, Workbench 3",
    });
    expect(roundAccess(m(".50 BMG", C12), profileAt(1)).text).toBe("Needs Jaeger LL3");
    // Ref trades it too, but the craft comes first.
    expect(roundAccess(m("M855A1"), null).status).toBe("craft");
  });

  it("lists a trader the profile has no level for without counting it, set or not", () => {
    const round = only(m("M855A1"), "barter");
    for (const gate of [profileAt(4), null]) {
      expect(roundAccess(round, gate)).toMatchObject({
        status: "other",
        text: "Ref LL4 trade",
        priceRUB: null,
      });
    }
  });

  it("says when a round can only be found", () => {
    expect(roundAccess(m("M995"), null)).toEqual({
      status: "raid",
      text: "Only found in raid",
      source: null,
      priceRUB: null,
      levelsShort: 0,
    });
  });

  it("opens every level and quest of the seven traders with no profile", () => {
    expect(roundAccess(m("M856A1"), null).text).toBe("Peacekeeper LL4");
    expect(roundAccess(m("PS", C762), null)).toMatchObject({
      status: "buyable",
      text: "Prapor LL3",
    });
  });
});

describe("questToDo", () => {
  it("names a quest unless the profile says it is done", () => {
    const source = m("PS", C762).sources[0]!;
    const { name, normalizedName } = source.quest!;
    for (const gate of [null, profileAt(3), advanced(profileAt(3))]) {
      expect(questToDo(source, gate)).toBe(name);
    }
    expect(questToDo(source, advanced(profileAt(3), normalizedName))).toBeNull();
    expect(questToDo(m("FMJ").sources[0]!, null)).toBeNull();
  });
});

describe("roundSources", () => {
  const listed = (round: AmmoRound, gate: PlayerProfile | null) =>
    roundSources(round, gate).map(({ source, state }) => [source.kind, source.seller, state]);

  it("lists every source with where the player stands, cash, then trades, then crafts", () => {
    const ps = m("PS", C762);
    const expected = [
      ["cash", "prapor", "level"],
      ["barter", "prapor", "open"],
    ];
    expect(listed(ps, profileAt(2))).toEqual(expected);
    expect(listed(reversed(ps), profileAt(2))).toEqual(expected);
    expect(listed(ps, advanced(profileAt(3)))[0]).toEqual(["cash", "prapor", "quest"]);
  });

  it("lists the lowest level first within a kind, whatever the price or the file's order", () => {
    const [cash, barter] = m("PS", C762).sources;
    const at = (source: AmmoSource, level: number, priceRUB: number) => ({
      ...source,
      level,
      priceRUB,
    });
    const sources = [
      at(barter!, 1, 900),
      at(cash!, 4, 10),
      at(cash!, 2, 50),
      at(cash!, 2, 40),
      at(barter!, 3, 5),
      at(cash!, 1, 90),
    ];
    for (const round of [
      { ...m("PS", C762), sources },
      { ...m("PS", C762), sources: [...sources].reverse() },
    ]) {
      expect(
        roundSources(round, null).map(({ source: s }) => [s.kind, s.level, s.priceRUB]),
      ).toEqual([
        ["cash", 1, 90],
        ["cash", 2, 40],
        ["cash", 2, 50],
        ["cash", 4, 10],
        ["barter", 1, 900],
        ["barter", 3, 5],
      ]);
    }
  });

  it("marks Ref and crafts as neither open nor locked", () => {
    expect(listed(m("M855A1"), null)).toEqual([
      ["barter", "ref", "untracked"],
      ["craft", "Workbench", "craft"],
    ]);
  });
});
