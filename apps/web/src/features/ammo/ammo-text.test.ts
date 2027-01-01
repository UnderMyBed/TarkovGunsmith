import { beforeAll, describe, expect, it } from "vitest";
import type { AmmoData } from "@tarkov/data";
import { C12, C556, C762, profileAt, roundNamed } from "../../test/ammo.js";
import { capturedAmmoData } from "../../test/captured-data.js";
import {
  armorText,
  betterText,
  costText,
  damageText,
  hitsText,
  materialName,
  percentText,
} from "./ammo-text.js";
import { armorPreset, targetOf, withVest } from "./armor.js";
import { evaluateRounds, type AmmoRow } from "./evaluate.js";
import { bestBuy, betterRounds } from "./recommend.js";

let data: AmmoData;
beforeAll(async () => {
  data = await capturedAmmoData();
});

const rows = (...rounds: AmmoData["rounds"][number][]) =>
  evaluateRounds(rounds, targetOf(armorPreset(4, data), data, 1), profileAt(2));
const m = (name: string, caliber = C556) => roundNamed(data, name, caliber);

describe("figures", () => {
  it("writes a chance without claiming none or all", () => {
    expect([0, 0.004, 0.13, 0.994, 1].map(percentText)).toEqual(["0", "<1", "13", "99", "100"]);
  });

  it("writes pellets, hits and prices", () => {
    expect([damageText(m("M855")), damageText(m("Express", C12))]).toEqual(["54", "9×35"]);
    const [fmj] = rows(m("FMJ"));
    expect(hitsText(fmj!)).toBe("10");
    expect(hitsText({ ...fmj!, kill: { ...fmj!.kill!, hitsToKill: null } })).toBe("40+");
    expect(hitsText({ ...fmj!, kill: null })).toBe("–");
    expect(costText(fmj!.access)).toBe("₽169 each");
    expect(costText(rows(m("M855A1"))[0]!.access)).toBe("about ₽1,494 each");
    expect(costText(rows(m("M995"))[0]!.access)).toBe("");
  });

  it("names a material it doesn't know by its id", () => {
    expect([materialName("UHMWPE"), materialName("Graphene")]).toEqual([
      "polyethylene",
      "graphene",
    ]);
  });
});

describe("armorText", () => {
  const text = (cls: 0 | 2 | 4 | 6) => armorText(armorPreset(cls, data), data);

  it("names the vest, the plate and what each is worth", () => {
    expect(text(4)).toBe(
      "AVS with a SPRTN Elaphros plate. Plate: class 4 ceramic, 45 durability. Vest behind it: class 3, 42 durability.",
    );
    expect(text(6)).toContain("AVS with an ESAPI IV plate.");
  });

  it("covers a vest alone, a plate-only rig and no armor", () => {
    expect(text(2)).toMatch(/^PACA\. No plate: class 2, \d+ durability\.$/);
    const rig = withVest(null, data.vests.find((v) => v.soft === null)!.id, data);
    expect(armorText(rig, data)).toMatch(/^Hexgrid with an? .+ plate\. Plate: [^.]+\.$/);
    expect(text(0)).toBe("Nothing in the way. Hits depend on damage alone.");
  });
});

describe("betterText", () => {
  const say = (list: readonly AmmoRow[], caliber = "5.56x45") =>
    betterText(bestBuy(list), betterRounds(list), caliber);
  const sost = () => ({
    ...m("SOST"),
    sources: m("SOST").sources.filter((s) => s.seller === "ref"),
  });

  it("says the player has the best only when nothing kills in fewer", () => {
    expect(say(rows(m("FMJ"), m("HP")))).toBe("You have it. Nothing in 5.56x45 kills in fewer.");
  });

  it("names what is better and how it is got", () => {
    expect(say(rows(m("FMJ"), m("M995")))).toBe(
      "M995 kills in fewer, but you can only find it in raid.",
    );
    expect(say(rows(m("FMJ"), m("M995"), m("SSA AP")))).toBe(
      "SSA AP, M995 kill in fewer, but you can only find them in raid.",
    );
    expect(say(rows(m("FMJ"), sost()))).toBe("SOST (Ref LL2 trade) kills in fewer.");
    expect(say(rows(m("FMJ"), sost(), m("M995")))).toBe(
      "M995 (only found in raid), SOST (Ref LL2 trade) kill in fewer.",
    );
  });

  it("compares with nothing when there is nothing to buy", () => {
    expect(say(rows(m("MAI AP", C762)), "7.62x39")).toBe("You can only find MAI AP in raid.");
    expect(say(rows(sost()))).toBe("Other ways to get one: SOST (Ref LL2 trade).");
    expect(say([])).toBe("No 5.56x45 round kills within 40 hits.");
  });
});
