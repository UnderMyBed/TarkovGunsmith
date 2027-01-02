import { describe, expect, it } from "vitest";
import { bonusText, skillText } from "./wording.js";

const text = (type: string, value: number, more: { skill?: string; station?: string } = {}) =>
  bonusText({ type, value, skill: more.skill }, more.station ?? "stash");

describe("bonusText", () => {
  it.each([
    ["StashSize", 300, "300 stash slots"],
    ["UnlockWeaponModification", 1, "Modify weapons and gear"],
    ["UnlockArmorRepair", 1, "Repair armor with repair kits"],
    ["UnlockWeaponRepair", 1, "Repair weapons with repair kits"],
    ["RepairArmorBonus", 0.03, "Armor repair costs −3%"],
    ["RepairWeaponBonus", 0.06, "Weapon repair costs −6%"],
    ["FuelConsumption", -0.5, "Fuel use −50%"],
    ["EnergyRegeneration", 0.04, "Energy regeneration +4%"],
    ["HydrationRegeneration", 0.1, "Hydration regeneration +10%"],
    ["HealthRegeneration", 0.12, "Health regeneration +12%"],
    ["DebuffEndDelay", -0.1, "Negative effects last −10%"],
    ["MaximumEnergyReserve", 10, "+10 maximum energy"],
    ["ScavCooldownTimer", -0.15, "Scav cooldown −15%"],
    ["QuestMoneyReward", 0.05, "Quest money +5%"],
    ["InsuranceReturnTime", -0.2, "Insurance return time −20%"],
    ["RagfairCommission", -0.3, "Flea market fee −30%"],
    ["ExperienceRate", 0.15, "Raid experience +15%"],
  ])("words %s %d", (type, value, expected) => {
    expect(text(type, value)).toBe(expected);
  });

  it("says which skills level faster, or slower", () => {
    const skill = "Combat";
    expect(text("SkillGroupLevelingBoost", 0.1, { skill })).toBe("Combat skills level +10% faster");
    expect(text("SkillGroupLevelingBoost", -0.03, { skill })).toBe("Combat skills level −3%");
    expect(text("SkillGroupLevelingBoost", 0.1)).toBe("");
  });

  it("says what a station's slots are for", () => {
    const slots = (station: string, value = 2) => text("AdditionalSlots", value, { station });
    expect(slots("bitcoin-farm", 10)).toBe("10 more graphics card slots");
    expect(slots("generator")).toBe("2 more fuel slots");
    expect(slots("water-collector", 1)).toBe("1 more filter slot");
    expect(slots("air-filtering-unit")).toBe("2 more filter slots");
    expect(slots("new-station")).toBe("2 more item slots");
  });

  it("gives nothing for a bonus of 0, and an empty text for one it has no words for", () => {
    expect(text("SkillGroupLevelingBoost", 0, { skill: "Combat" })).toBeNull();
    expect(text("TeleportToLabs", 0)).toBeNull();
    expect(text("TeleportToLabs", 1)).toBe("");
  });
});

describe("skillText", () => {
  it("keeps upstream's name, and splits one that is still an id", () => {
    expect(skillText("Hideout Management")).toBe("Hideout Management");
    expect(skillText("StressResistance")).toBe("Stress Resistance");
  });
});
