import { describe, expect, it } from "vitest";
import { DEFAULT_PROFILE, type PlayerProfile } from "./build-schema.js";
import { itemAvailability } from "./item-availability.js";
import { fixtureSnapshot } from "./__test-utils__/fixture-snapshot.js";
import { snapshotWeaponList, snapshotWeaponPresets } from "./snapshot/views.js";
import { presetAvailability } from "./preset-availability.js";

const TT_GOLDEN = "5b3b713c5acfc4330140bd8d";
const M4A1_CARBINE = "5af08cf886f774223c269184";
const M4A1_SOPMOD = "5a8ae73886f7747b2e6e1416";
const TT_GOLDEN_DEFAULT = "5b44abe986f774283e2e3512";

const withTraders = (traders: Partial<PlayerProfile["traders"]>): PlayerProfile => ({
  ...DEFAULT_PROFILE,
  traders: { ...DEFAULT_PROFILE.traders, ...traders },
});
const WITH_FLEA: PlayerProfile = { ...DEFAULT_PROFILE, flea: true, level: 20 };

async function load() {
  const { snapshot, prices } = await fixtureSnapshot();
  const byWeapon = snapshotWeaponPresets(snapshot, prices.prices);
  const weapons = snapshotWeaponList(snapshot, prices.prices);
  const presetById = new Map(Object.values(byWeapon).flatMap((list) => list.map((p) => [p.id, p])));
  const availability = (presetId: string, profile: PlayerProfile) => {
    const preset = presetById.get(presetId);
    if (preset === undefined) throw new Error(`fixture lost preset ${presetId}`);
    return presetAvailability(preset, profile);
  };
  const weapon = (id: string) => weapons.find((w) => w.id === id);
  return { availability, weapon };
}

describe("presetAvailability", () => {
  it("reads the preset's own trader offers and barters, tagged with the preset", async () => {
    const { availability } = await load();
    // Peacekeeper LL2 barters the Carbine; Mechanic LL2 barters the SOPMOD II.
    expect(availability(M4A1_CARBINE, withTraders({ peacekeeper: 2 }))).toMatchObject({
      available: true,
      kind: "barter",
      traderNormalizedName: "peacekeeper",
      preset: { id: M4A1_CARBINE, normalizedName: "colt-m4a1-556x45-assault-rifle-carbine" },
    });
    expect(availability(M4A1_SOPMOD, withTraders({ peacekeeper: 2 }))).toMatchObject({
      available: false,
      reason: "trader-ll-required",
      traderNormalizedName: "mechanic",
      minLevel: 2,
      preset: { id: M4A1_SOPMOD },
    });
  });

  it("reads the preset's own flea listing, which the weapon's offers leave out", async () => {
    // Nothing sells the golden TT's default preset but the flea market.
    const { availability, weapon } = await load();
    expect(availability(TT_GOLDEN_DEFAULT, DEFAULT_PROFILE)).toEqual({
      available: false,
      reason: "flea-locked",
    });
    expect(availability(TT_GOLDEN_DEFAULT, WITH_FLEA)).toEqual({
      available: true,
      kind: "flea",
      priceRUB: 31109,
    });

    // Weapon-level availability is unchanged: it reads the receiver's own flea entry.
    const tt = weapon(TT_GOLDEN);
    if (tt === undefined) throw new Error("fixture lost the golden TT");
    expect(tt.buyFor.filter((entry) => entry.preset !== undefined)).toEqual([]);
    expect(itemAvailability(tt, WITH_FLEA)).toEqual({
      available: true,
      kind: "flea",
      priceRUB: 31109,
    });
  });

  it("reads a preset with no offers as having no sources", () => {
    expect(presetAvailability({ buyFor: [] }, WITH_FLEA)).toEqual({
      available: false,
      reason: "no-sources",
    });
  });
});
