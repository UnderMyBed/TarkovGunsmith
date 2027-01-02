import { STATION } from "./stations.js";

/** A bonus as upstream sends it. `value` is a fraction, or a number of slots or points. */
export interface RawBonus {
  readonly type: string;
  readonly value: number;
  readonly skill?: string | undefined;
}

/** "+5%" or "−5%", from a fraction. */
const percent = (value: number): string =>
  `${value > 0 ? "+" : "−"}${Math.abs(Math.round(value * 100))}%`;

/** What a station's extra slots take, by slug. */
const SLOTS: ReadonlyMap<string, string> = new Map([
  [STATION.bitcoinFarm, "graphics card"],
  ["generator", "fuel"],
  ["water-collector", "filter"],
  ["air-filtering-unit", "filter"],
]);

const WORDS: ReadonlyMap<string, (bonus: RawBonus, station: string) => string> = new Map(
  Object.entries({
    StashSize: ({ value }) => `${value} stash slots`,
    UnlockWeaponModification: () => "Modify weapons and gear",
    UnlockArmorRepair: () => "Repair armor with repair kits",
    UnlockWeaponRepair: () => "Repair weapons with repair kits",
    RepairArmorBonus: ({ value }) => `Armor repair costs ${percent(-value)}`,
    RepairWeaponBonus: ({ value }) => `Weapon repair costs ${percent(-value)}`,
    SkillGroupLevelingBoost: ({ value, skill }) =>
      skill === undefined
        ? ""
        : `${skill} skills level ${percent(value)}${value > 0 ? " faster" : ""}`,
    FuelConsumption: ({ value }) => `Fuel use ${percent(value)}`,
    EnergyRegeneration: ({ value }) => `Energy regeneration ${percent(value)}`,
    HydrationRegeneration: ({ value }) => `Hydration regeneration ${percent(value)}`,
    HealthRegeneration: ({ value }) => `Health regeneration ${percent(value)}`,
    DebuffEndDelay: ({ value }) => `Negative effects last ${percent(value)}`,
    MaximumEnergyReserve: ({ value }) => `+${value} maximum energy`,
    ScavCooldownTimer: ({ value }) => `Scav cooldown ${percent(value)}`,
    QuestMoneyReward: ({ value }) => `Quest money ${percent(value)}`,
    InsuranceReturnTime: ({ value }) => `Insurance return time ${percent(value)}`,
    RagfairCommission: ({ value }) => `Flea market fee ${percent(value)}`,
    ExperienceRate: ({ value }) => `Raid experience ${percent(value)}`,
    AdditionalSlots: ({ value }, station) =>
      `${value} more ${SLOTS.get(station) ?? "item"} slot${value > 1 ? "s" : ""}`,
  } satisfies Record<string, (bonus: RawBonus, station: string) => string>),
);

/**
 * What a bonus gives, in words. `null` for one of 0, which gives nothing, and "" for one
 * without words here.
 */
export function bonusText(bonus: RawBonus, station: string): string | null {
  if (bonus.value === 0) return null;
  return WORDS.get(bonus.type)?.(bonus, station) ?? "";
}

/** A skill's name. One upstream has no name for goes by its id, in words. */
export const skillText = (name: string): string => name.replace(/(?<=[a-z])(?=[A-Z])/g, " ");
