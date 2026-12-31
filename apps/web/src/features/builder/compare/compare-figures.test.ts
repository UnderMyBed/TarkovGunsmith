import { beforeAll, describe, expect, it } from "vitest";
import {
  partsById,
  snapshotPartCatalog,
  snapshotWeaponList,
  snapshotWeaponPresets,
  toBuildPayload,
  type BuildV6,
  type PriceGate,
} from "@tarkov/data";
import type { GameData } from "../../builds/build-figures.js";
import { capturedBuilderData } from "../../../test/captured-data.js";
import { LL2_PROFILE, M4A1, M4A1_24 } from "../../../test/m4a1-24.js";
import {
  compared,
  partDifferences,
  partEffect,
  priceNotes,
  problemsOf,
  statLines,
  type Compared,
} from "./compare-figures.js";

const PM = "5448bd6b4bdc2dfc2f8b4569";
const GRIP = "mod_pistol_grip";
const A2_GRIP = "55d4b9964bdc2d1d4e8b456e";

let game: GameData;
beforeAll(async () => {
  const { snapshot, prices } = await capturedBuilderData();
  game = {
    snapshot,
    weapons: new Map(snapshotWeaponList(snapshot, prices.prices).map((w) => [w.id, w])),
    parts: partsById(snapshotPartCatalog(snapshot, prices.prices)),
    presets: snapshotWeaponPresets(snapshot, prices.prices),
    prices: { state: "ready", asOf: "2026-12-31T00:00:00.000Z" },
  };
});

type Known = Compared & { figures: NonNullable<Compared["figures"]> };
const noQuests = () => undefined;

function side(
  attachments: Readonly<Record<string, string>>,
  { name = "", gate = null as PriceGate, weaponId = M4A1, orphaned = [] as string[] } = {},
): Known {
  const build: BuildV6 = toBuildPayload(
    { weaponId, attachments: { ...attachments }, orphaned },
    { name },
  );
  return compared(game, gate, build, null) as Known;
}
const without = (...paths: string[]) =>
  Object.fromEntries(Object.entries(M4A1_24).filter(([path]) => !paths.includes(path)));
const lines = (a: Known, b: Known) =>
  Object.fromEntries(statLines(game, a.figures, b.figures).map((l) => [l.label, l]));

describe("statLines", () => {
  it("is the same all the way down for one build twice", () => {
    const night = side(M4A1_24);
    for (const line of statLines(game, night.figures, night.figures)) {
      expect([line.label, line.note, line.direction]).toEqual([line.label, "Same", null]);
      expect(line.left).toBe(line.right);
    }
  });

  it("says how the right build compares, and which way is better", () => {
    // The PMAG D60 costs 7 ergonomics and adds weight.
    const by = lines(side(M4A1_24), side(without("mod_magazine")));
    expect(by.Ergonomics).toMatchObject({ note: "7 better", direction: "better" });
    expect(by["Weight, kg"]!.direction).toBe("better");
    expect(by["Vertical recoil"]).toMatchObject({ note: "Same" });
    expect(by.Price!.note).toMatch(/^₽[\d,]+ less$/);
    const back = lines(side(without("mod_magazine")), side(M4A1_24));
    expect(back.Ergonomics).toMatchObject({ note: "7 worse", direction: "worse" });
    expect(back.Price).toMatchObject({ direction: "worse" });
  });

  it("shows no accuracy for a gun with no barrel", () => {
    const bare = side({});
    expect(lines(side(M4A1_24), bare)["Accuracy, MOA"]).toMatchObject({
      right: "None",
      note: "One has no barrel",
      direction: null,
    });
    expect(lines(bare, bare)["Accuracy, MOA"]).toMatchObject({
      left: "None",
      note: "Neither has a barrel",
    });
  });

  it("sets two prices against each other only when they leave the same things out", () => {
    const night = side(M4A1_24, { gate: LL2_PROFILE, name: "Night" });
    const gripless = side(without(GRIP), { gate: LL2_PROFILE, name: "No grip" });
    const magless = side(without("mod_magazine"), { gate: LL2_PROFILE, name: "No mag" });
    expect(lines(night, gripless).Price!.note).toMatch(/^₽[\d,]+ less$/);
    expect(priceNotes(game, LL2_PROFILE, [night, gripless], noQuests)).toEqual([
      "Neither price includes PMAG D60 (needs Mechanic LL4).",
    ]);
    expect(lines(night, magless).Price).toMatchObject({
      note: "Not like for like",
      direction: null,
    });
    expect(priceNotes(game, LL2_PROFILE, [night, magless], noQuests)).toEqual([
      "The price of Night leaves out PMAG D60 (needs Mechanic LL4).",
    ]);
  });

  it("compares no prices before they are in", () => {
    const loading: GameData = { ...game, prices: { state: "loading" } };
    const build = side(M4A1_24).build;
    const night = compared(loading, null, build, null) as Known;
    const price = statLines(loading, night.figures, night.figures).at(-1);
    expect(price).toEqual({ label: "Price", left: "—", right: "—", note: "", direction: null });
  });
});

describe("partDifferences", () => {
  it("lists nothing for the same parts", () => {
    const night = side(M4A1_24).figures;
    expect(partDifferences(night, night)).toEqual({ differ: [], same: 24 });
  });

  it("tells an empty slot from one the other build doesn't have", () => {
    const { differ, same } = partDifferences(
      side(M4A1_24).figures,
      side({ ...without("mod_stock", "mod_reciever/mod_scope"), [GRIP]: A2_GRIP }).figures,
    );
    const by = Object.fromEntries(differ.map((d) => [d.path, d]));
    expect(by[GRIP]).toMatchObject({
      slot: "Pistol grip",
      left: { itemId: M4A1_24[GRIP] },
      right: { itemId: A2_GRIP },
    });
    expect(by.mod_stock).toMatchObject({ right: "empty" });
    expect(by["mod_reciever/mod_scope"]).toMatchObject({ right: "empty" });
    expect(by["mod_reciever/mod_scope/mod_scope"]).toMatchObject({ right: "no-slot" });
    expect(same + differ.length).toBe(24);
  });

  it("covers both builds' slots when the guns differ", () => {
    const pm = side(game.presets[PM]!.find((p) => p.isDefault)!.attachments, { weaponId: PM });
    const { differ, same } = partDifferences(side(M4A1_24).figures, pm.figures);
    const right = differ.filter((d) => typeof d.right !== "string").length;
    expect(right + same).toBe(pm.figures.resolved.placed.length);
  });
});

it("says what a part does on its gun", () => {
  const { figures } = side(M4A1_24);
  const effect = (id: string) => partEffect(figures, game.parts.get(id)!);
  expect(effect(M4A1_24[GRIP]!)).toMatch(/^\+\d+(\.\d)? ergo, −\d+(\.\d)? recoil$/);
  expect(effect(M4A1_24.mod_magazine!)).toBe("−7 ergo");
  expect(effect(M4A1_24["mod_reciever/mod_scope/mod_scope"]!)).toBe("No ergo or recoil");
});

it("names what is wrong with a build, and nothing about what it costs", () => {
  const problem = (s: Known) => problemsOf(game, LL2_PROFILE, s, s.figures, noQuests);
  expect(problem(side(M4A1_24, { gate: LL2_PROFILE }))).toEqual([]);
  const unfit = `A part of this build doesn't fit the gun: ${game.parts.get(A2_GRIP)!.shortName}.`;
  expect(problem(side(M4A1_24, { orphaned: [A2_GRIP] }))).toEqual([unfit]);
  // Every one of them: a part left out is not hidden behind the receiver that is missing too.
  expect(problem(side({}, { orphaned: [A2_GRIP] }))).toEqual(
    expect.arrayContaining([unfit, expect.stringContaining("receiver") as string]),
  );
});

it("knows a build whose gun is gone by its name alone", () => {
  const gone = toBuildPayload({ weaponId: "gone", attachments: {}, orphaned: [] }, { name: "Old" });
  expect(compared(game, null, gone, "mine")).toMatchObject({
    name: "Old",
    savedId: "mine",
    figures: null,
  });
});
