import { describe, expect, it } from "vitest";
import { weaponSpec } from "@tarkov/ballistics";
import {
  fixturePartCatalog,
  fixtureWeaponList,
  fixtureWeaponTree,
} from "./__test-utils__/fixture-snapshot.js";
import { fixtureClient } from "./__fixtures__/client.js";
import oracle from "./__fixtures__/preset-oracle-sample.json" with { type: "json" };
import tasks from "./__fixtures__/tasks-sample.json" with { type: "json" };
import { partsById, snapshotPartSchema, type AttachablePart } from "./queries/parts.js";
import { presetRecordSchema, selectWeaponPreset } from "./queries/presets.js";
import { resolveBuild } from "./build-core/resolve.js";
import { adaptMod, adaptWeapon } from "./ballistic-adapters.js";
import type { ItemsDocument } from "./queries/documents.js";

/**
 * Upstream's own presets are the ground truth this guards: placed by the real placer
 * (`selectWeaponPreset`), every part of a real preset must reproduce the preset's
 * ergonomics, recoil and MOA through the Builder's stat path.
 *
 * MOA needs care too. Upstream computes a preset's `moa` without accuracy modifiers
 * (tarkov-data-manager `preset-data.mjs`), and rounds it to 0.01. The Builder's MOA is that
 * base × (1 − Σ`accuracyModifier`): the base is checked against `moa` to its rounding, and the
 * whole figure against `moa × (1 − Σ)`. The accuracy factor itself has no oracle.
 *
 * One upstream convention needs care. A preset lists a repeated part once with a `count`
 * (the M700 MRS: 3× KeyMod rail), and upstream's preset stats count each DISTINCT part once.
 * The Builder counts every physical part, matching `resolveBuild` and, as an unverified
 * assumption, the in-game sum over fitted mods. So the oracle is checked over distinct parts,
 * and the per-part figure must differ from it by exactly the extra copies.
 */
const PRESETS = [
  "5af08cf886f774223c269184", // Colt M4A1 "Carbine" default: barrel, scope, magazine
  "5c0c1d6586f7743e5335d264", // Remington Model 700 default: 32 ergo upstream
  "5d38517786f7742a1468cf6a", // Remington Model 700 MRS: 3× KeyMod rail, fractional ergonomics
  "59e8d2ab86f77407f03fc9c2", // Kalashnikov AKM default
  "624d7a3691f0160c7324c3f4", // Chiappa Rhino 50DS default: a cylinder magazine with slots
  "5a43a85186f7746c914b947a", // AKS-74UN "Zenit": 30 loaded rounds, an ambiguous placement
  "584148f2245977598f1ad387", // MP-133 default
  "5a8ae54786f7743b5e013ba0", // MP-133 Tactical: RTC muzzle +0.05 accuracy on a 37.84 MOA base
  "5f06d6bb4010601e3232cd22", // Mossberg 590A1 default: a +0.05 accuracy barrel
  "5bd056fa86f7743aba7658cd", // MP7A1 default: no barrel slot, the receiver's own dispersion
  "69eb793db978f26a9304e78c", // MP7A1 "Wedge": +0.06 accuracy across two parts
];
/** Upstream rounds a preset's `moa` to 0.01. */
const MOA_ROUNDING = 0.005 + 1e-9;
const M700_MRS = "5d38517786f7742a1468cf6a";
const KEYMOD_RAIL = "5a9d6d00a2750c5c985b5305";

// No barters: the oracle's items capture holds presets and their parts, not the ingredients the
// shared barter sample names, and this test reads stats only.
// Nor objectives on the tasks: the Gunsmith quests ask for parts it does not hold either.
const tasksWithoutObjectives = structuredClone(tasks);
for (const task of Object.values(tasksWithoutObjectives.document.data.tasks)) task.objectives = [];
const client = fixtureClient({
  items: oracle,
  tasks: tasksWithoutObjectives,
  barters: { document: { data: [] }, lang: {} },
});

async function statsOf(presetId: string) {
  const [doc, weapons, parts] = await Promise.all([
    client.fetchResource<ItemsDocument>("items"),
    fixtureWeaponList(client),
    fixturePartCatalog(client),
  ]);
  const record = presetRecordSchema.parse(doc.items[presetId]);
  const weaponId = record.properties.baseItem;
  const tree = await fixtureWeaponTree(client, weaponId);
  // One preset at a time, through the same placer `selectWeaponPresets` loops over.
  const preset = selectWeaponPreset(doc, tree.graph, presetId);
  if (preset === null || "reason" in preset) throw new Error(`preset ${presetId} was not placed`);

  const byId = partsById(parts);
  const { placed: entries, orphaned: missing } = resolveBuild(tree, preset.attachments, byId);
  const weapon = adaptWeapon(weapons.find((w) => w.id === weaponId)!);
  const perPart = weaponSpec(
    weapon,
    entries.map((e) => adaptMod(e.part)),
  );
  const distinctParts = [...new Map(entries.map((e) => [e.part.id, e.part])).values()];
  const distinct = weaponSpec(weapon, distinctParts.map(adaptMod));
  return { doc, record, entries, missing, perPart, distinct, byId, weapon };
}

describe("weaponSpec over every part of a real preset", () => {
  it.each(PRESETS)("matches upstream preset %s over distinct parts", async (presetId) => {
    const { record, missing, distinct } = await statsOf(presetId);
    expect(missing).toEqual([]);
    expect(distinct.ergonomics).toBeCloseTo(record.properties.ergonomics, 6);
    expect(
      Math.abs(distinct.verticalRecoil - record.properties.recoilVertical),
    ).toBeLessThanOrEqual(0.5);
    expect(
      Math.abs(distinct.horizontalRecoil - record.properties.recoilHorizontal),
    ).toBeLessThanOrEqual(0.5);
    expect(Math.abs(distinct.baseMoa - record.properties.moa)).toBeLessThanOrEqual(MOA_ROUNDING);
    expect(
      Math.abs(distinct.accuracy - record.properties.moa * (1 - distinct.accuracyModifier)),
    ).toBeLessThanOrEqual(MOA_ROUNDING * (1 - distinct.accuracyModifier));
  });

  it.each(PRESETS.filter((id) => id !== M700_MRS))(
    "counts each part of %s once, so per-part and distinct agree",
    async (presetId) => {
      const { perPart, distinct } = await statsOf(presetId);
      expect(perPart).toEqual(distinct);
    },
  );

  it("counts all three MRS rails, off upstream by exactly the two extra copies", async () => {
    const { record, entries, perPart, distinct, byId } = await statsOf(M700_MRS);
    expect(entries.filter((e) => e.part.id === KEYMOD_RAIL)).toHaveLength(3);
    const rail = adaptMod(byId.get(KEYMOD_RAIL)!);
    expect(rail.ergonomicsDelta).toBe(-0.15);
    expect(perPart.ergonomics).toBeCloseTo(
      record.properties.ergonomics + 2 * rail.ergonomicsDelta,
      6,
    );
    expect(perPart.weight).toBeCloseTo(distinct.weight + 2 * rail.weight, 9);
  });
});

/**
 * The evidence behind `adaptMod` giving ammo no stat modifiers. No live preset places a cartridge
 * in a revolver `camora_*` slot, but magazine-loaded presets carry cartridges, and upstream's
 * recoil for them leaves the cartridge's `recoilModifier` out.
 */
describe("cartridge recoil in an upstream preset", () => {
  const AKS74UN_PRESET = "5a43a85186f7746c914b947a"; // AKS-74UN loaded with 30 rounds
  const CARTRIDGE = "56dfef82d2720bbd668b4567"; // recoilModifier 0.07 upstream

  it("is excluded: 67 upstream, which counting the round once would make 74.5", async () => {
    const { doc, record, entries, perPart, weapon } = await statsOf(AKS74UN_PRESET);
    // The rounds sit in the magazine, which no slot models; the placer leaves them out.
    expect(entries.map((e) => e.part.id)).not.toContain(CARTRIDGE);
    expect(record.properties.recoilVertical).toBe(67);
    expect(perPart.verticalRecoil).toBeCloseTo(67, 0);

    const raw = doc.items[CARTRIDGE] as { properties: { recoilModifier: number } };
    expect(raw.properties.recoilModifier).toBe(0.07);
    // A magazine-loaded round is reachable through no slot, so the Builder catalog does not
    // carry it; parse it through the same part schema to ask adaptMod about it.
    const round: AttachablePart = { ...snapshotPartSchema.parse(raw), buyFor: [] };
    const withRound = weaponSpec(weapon, [
      ...entries.map((e) => adaptMod(e.part)),
      { ...adaptMod(round), recoilModifier: raw.properties.recoilModifier },
    ]);
    expect(withRound.verticalRecoil).toBeCloseTo(74.5, 0);
    // adaptMod applies the preset's rule: the round adds weight, not recoil.
    expect(adaptMod(round).recoilModifier).toBe(0);
  });
});

/**
 * The evidence that upstream's preset `moa` leaves accuracy modifiers out: the MP-133 Tactical
 * reads exactly what the plain MP-133 does, though its Remington tactical choke carries +0.05.
 */
describe("accuracy modifiers in an upstream preset's MOA", () => {
  const MP133_DEFAULT = "584148f2245977598f1ad387";
  const MP133_TACTICAL = "5a8ae54786f7743b5e013ba0";

  it("are left out: both MP-133 presets read 37.84, and the Builder's tactical reads 5% lower", async () => {
    const plain = await statsOf(MP133_DEFAULT);
    const tactical = await statsOf(MP133_TACTICAL);
    expect(plain.record.properties.moa).toBe(37.84);
    expect(tactical.record.properties.moa).toBe(37.84);
    expect(plain.distinct.accuracyModifier).toBe(0);
    expect(tactical.distinct.accuracyModifier).toBeCloseTo(0.05, 12);
    expect(tactical.distinct.baseMoa).toBeCloseTo(plain.distinct.baseMoa, 12);
    expect(tactical.distinct.accuracy).toBeCloseTo(tactical.distinct.baseMoa * 0.95, 12);
  });
});
