/**
 * Contract check: does the live `json.tarkov.dev` document still say what our
 * fixtures and our math assume it says?
 *
 * This is the automation recommended by docs/operations/data-api-audit.md. The
 * audit's central finding was that a 100% green unit suite could not detect a
 * 100x recoil error or a 35-58x armor durability error, because every fixture
 * it ran on carried magnitudes that cannot occur upstream. Unit tests compare
 * our code against our assumptions; only this compares our assumptions against
 * reality.
 *
 * Deliberately NOT part of `pnpm test`: it needs the network, so it would make
 * the pre-merge gate fail on upstream's availability rather than on our code.
 * It runs on a schedule instead — see .github/workflows/upstream-contract.yml.
 *
 *   pnpm turbo run build --filter "@tarkov/optimizer..."   # the recoil-floor check runs it
 *   pnpm verify:upstream
 */
import {
  PS_545,
  BT_545,
  BP_545,
  M855,
  M995,
} from "../packages/ballistics/src/__fixtures__/ammo.js";
import {
  PACA_C2,
  MF_UNTAR_C3,
  SIX_B13_C4,
  FORT_DEFENDER_C5,
  HEXGRID_C6,
  ZABRALO_C6,
} from "../packages/ballistics/src/__fixtures__/armor.js";
import {
  M4A1,
  AR15_BARREL_10_3,
  CQR_GRIP,
  HAMR_SCOPE,
  UBR_GEN2_STOCK,
  VP09_MUZZLE_BRAKE,
} from "../packages/ballistics/src/__fixtures__/weapons.js";
import { isDeepStrictEqual } from "node:util";
import { gzipSync } from "node:zlib";
import { createTarkovClient } from "../packages/tarkov-data/src/client.js";
import { fetchAmmoList } from "../packages/tarkov-data/src/queries/ammoList.js";
import { fetchArmorList } from "../packages/tarkov-data/src/queries/armorList.js";
import { buildAmmoData } from "../packages/tarkov-data/src/ammo-data/generate.js";
import { opensToProfile } from "../packages/tarkov-data/src/ammo-data/rounds.js";
import { AMMO_BUDGET } from "../packages/tarkov-data/src/ammo-data/limits.js";
import { parseAmmoData } from "../packages/tarkov-data/src/ammo-data/load.js";
import type { AmmoDocuments } from "../packages/tarkov-data/src/ammo-data/read.js";
import { FLEA_FEE_RATE, FLEA_LEVEL } from "../packages/tarkov-data/src/hideout-data/flea.js";
import { buildHideoutData } from "../packages/tarkov-data/src/hideout-data/generate.js";
import { HIDEOUT_BUDGET } from "../packages/tarkov-data/src/hideout-data/limits.js";
import { parseHideoutData } from "../packages/tarkov-data/src/hideout-data/load.js";
import { packHideoutData } from "../packages/tarkov-data/src/hideout-data/packed.js";
import { buildMapData } from "../packages/tarkov-data/src/map-data/generate.js";
import { MAP_BUDGET } from "../packages/tarkov-data/src/map-data/limits.js";
import { parseMapData } from "../packages/tarkov-data/src/map-data/load.js";
import { packMapData } from "../packages/tarkov-data/src/map-data/packed.js";
import { fetchMapDocuments, MODE_PATHS } from "../packages/tarkov-data/src/map-data/read.js";
import {
  buildQuestData,
  fetchQuestDocuments,
} from "../packages/tarkov-data/src/quest-data/generate.js";
import { QUEST_BUDGET } from "../packages/tarkov-data/src/quest-data/limits.js";
import { parseQuestData } from "../packages/tarkov-data/src/quest-data/load.js";
import { packQuestData } from "../packages/tarkov-data/src/quest-data/packed.js";
import type { QuestData } from "../packages/tarkov-data/src/quest-data/types.js";
import type { QuestDocuments } from "../packages/tarkov-data/src/quest-data/read.js";
import { buildBuilderSnapshot } from "../packages/tarkov-data/src/snapshot/generate.js";
import {
  SnapshotDriftError,
  type SnapshotDocuments,
} from "../packages/tarkov-data/src/snapshot/records.js";
import { SNAPSHOT_BUDGET, UPSTREAM_FLOORS } from "../packages/tarkov-data/src/snapshot/limits.js";
import { parseBuilderSnapshot } from "../packages/tarkov-data/src/snapshot/load.js";
import { packSnapshot } from "../packages/tarkov-data/src/snapshot/packed.js";
import { COMPLETED_QUESTS_CAP } from "../packages/tarkov-data/src/build-schema.js";
import {
  snapshotPartCatalog,
  snapshotWeaponList,
  snapshotWeaponPresets,
  snapshotWeaponTree,
} from "../packages/tarkov-data/src/snapshot/views.js";
import type { ItemsDocument } from "../packages/tarkov-data/src/queries/documents.js";
import {
  buildSlotGraph,
  selectWeaponTree,
} from "../packages/tarkov-data/src/queries/slot-graph.js";
import type { WeaponListItem } from "../packages/tarkov-data/src/queries/weaponList.js";
import { presetRecordSchema } from "../packages/tarkov-data/src/queries/presets.js";
import type { BuilderPrices, BuilderSnapshot } from "../packages/tarkov-data/src/snapshot/types.js";
import type { PlayerProfile } from "../packages/tarkov-data/src/build-schema.js";
import { PACKED_LIMITS } from "../packages/optimizer/src/least-recoil.js";
import { optimize } from "../packages/optimizer/src/optimize.js";
import { partsById, type AttachablePart } from "../packages/tarkov-data/src/queries/parts.js";
import { resolveBuild } from "../packages/tarkov-data/src/build-core/resolve.js";
import { adaptMod, adaptWeapon } from "../packages/tarkov-data/src/ballistic-adapters.js";
import { weaponSpec } from "../packages/ballistics/src/weapon/weaponSpec.js";

const UPSTREAM = "https://json.tarkov.dev";
const API_BASE = `${UPSTREAM}/${MODE_PATHS.pvp}/`;
const ITEMS_URL = `${API_BASE}items`;

interface LiveItem {
  id: string;
  weight?: number;
  /** Top-level, and a PERCENT: unlike the fraction-scale modifiers under `properties`. */
  velocity?: number | null;
  properties?: Record<string, unknown> | null;
}
interface LiveDocument {
  data: {
    items: Record<string, LiveItem>;
    armorMaterials: Record<string, { id: string; destructibility: number }>;
    itemCategories: Record<string, unknown>;
  };
}

const failures: string[] = [];
const notes: string[] = [];

function check(label: string, ok: boolean, detail: string): void {
  if (ok) return;
  failures.push(`${label}: ${detail}`);
}

/** Compare a fixture value against upstream, tolerating float representation only. */
function checkNumber(label: string, actual: unknown, expected: number): void {
  const ok = typeof actual === "number" && Math.abs(actual - expected) < 1e-9;
  check(label, ok, `fixture has ${expected}, upstream has ${String(actual)}`);
}

async function main(): Promise<void> {
  process.stdout.write(`Fetching ${ITEMS_URL} ...\n`);
  const response = await fetch(ITEMS_URL, { headers: { "accept-encoding": "gzip" } });
  if (!response.ok) {
    process.stderr.write(`FETCH FAILED: ${response.status} ${response.statusText}\n`);
    process.exit(2);
  }
  const doc = (await response.json()) as LiveDocument;

  // ---- 1. Document shape ------------------------------------------------
  // A new top-level shape means every fetcher in packages/tarkov-data is
  // reading a document that no longer exists in the form it expects.
  check("shape", typeof doc.data?.items === "object", "data.items missing");
  check("shape", typeof doc.data?.armorMaterials === "object", "data.armorMaterials missing");
  check("shape", typeof doc.data?.itemCategories === "object", "data.itemCategories missing");
  if (failures.length > 0) {
    report();
    return;
  }

  const items = Object.values(doc.data.items);
  const byId = doc.data.items;
  notes.push(`${items.length} items in the live document`);

  // ---- 2. Unit-scale invariants -----------------------------------------
  // These are the exact scales audit §B and §G recorded. A change here is the
  // signal that an adapter is now converting into the wrong unit, which is the
  // failure mode that went undetected for years.
  const propsOfType = (type: string) =>
    items.map((i) => i.properties).filter((p) => p?.["propertiesType"] === type) as Record<
      string,
      unknown
    >[];

  const recoilModifiers = propsOfType("ItemPropertiesWeaponMod")
    .map((p) => p["recoilModifier"])
    .filter((v): v is number => typeof v === "number");
  const recoilMin = Math.min(...recoilModifiers);
  const recoilMax = Math.max(...recoilModifiers);
  check(
    "unit/recoilModifier",
    recoilMin >= -1 && recoilMax <= 1,
    `expected a fraction in [-1, 1], got [${recoilMin}, ${recoilMax}] — a percent scale here means the 100x error of §B has returned`,
  );
  notes.push(`recoilModifier range [${recoilMin}, ${recoilMax}] (fraction)`);

  // Every slot-attachable part type: barrels carry one too (up to 0.1 live).
  const accuracyModifiers = [
    "ItemPropertiesWeaponMod",
    "ItemPropertiesBarrel",
    "ItemPropertiesScope",
    "ItemPropertiesMagazine",
  ]
    .flatMap(propsOfType)
    .map((p) => p["accuracyModifier"])
    .filter((v): v is number => typeof v === "number");
  const accMin = Math.min(...accuracyModifiers);
  const accMax = Math.max(...accuracyModifiers);
  check(
    "unit/accuracyModifier",
    accMin >= -1 && accMax <= 1,
    `expected a fraction in [-1, 1], got [${accMin}, ${accMax}]`,
  );
  check(
    "sign/accuracyModifier",
    accMax > 0,
    "expected at least one POSITIVE accuracyModifier — positive means BETTER accuracy, and weaponSpec inverts the sign on that basis (§C)",
  );
  notes.push(`accuracyModifier range [${accMin}, ${accMax}] (fraction, positive = better)`);

  const armorDamages = propsOfType("ItemPropertiesAmmo")
    .map((p) => p["armorDamage"])
    .filter((v): v is number => typeof v === "number");
  const adMin = Math.min(...armorDamages);
  const adMax = Math.max(...armorDamages);
  check(
    "unit/armorDamage",
    adMax > 1 && adMax <= 100,
    `expected a percentage in (1, 100], got [${adMin}, ${adMax}] — armorDamage feeds armorDamage() as /100`,
  );
  notes.push(`armorDamage range [${adMin}, ${adMax}] (percent)`);

  // Armor class bounds the durability formula's clamp behaviour: the lower
  // clamp rails are unreachable only while class stays <= 6. See armorDamage.ts.
  const armorClasses = propsOfType("ItemPropertiesArmor")
    .map((p) => p["class"])
    .filter((v): v is number => typeof v === "number");
  const maxClass = Math.max(...armorClasses);
  check(
    "bounds/armorClass",
    maxClass <= 6,
    `expected max armor class 6, got ${maxClass} — the clamp-rail analysis in armorDamage.ts assumes class <= 6`,
  );

  const destructibilities = Object.values(doc.data.armorMaterials).map((m) => m.destructibility);
  const maxDestr = Math.max(...destructibilities);
  check("bounds/destructibility", maxDestr <= 1, `expected destructibility <= 1, got ${maxDestr}`);
  notes.push(
    `armorMaterials: ${Object.values(doc.data.armorMaterials)
      .map((m) => `${m.id}=${m.destructibility}`)
      .join(", ")}`,
  );

  // The #220 stats. `velocity` is top-level and a percent (-11 = -11%); the magazine figures
  // are fractions; `centerOfImpact` (cm at 100 m) sits only on weapons and barrels, never
  // negative. The optimizer's max-accuracy search relies on that: it takes a higher summed
  // accuracyModifier as a lower MOA for every barrel, true only while the barrel's and the
  // weapon's centerOfImpact add up to 0 or more (packages/optimizer/src/problem.ts).
  const partVelocities = items
    .filter((i) => {
      const type = i.properties?.["propertiesType"];
      return type !== "ItemPropertiesAmmo" && type !== "ItemPropertiesWeapon";
    })
    .map((i) => i.velocity)
    .filter((v): v is number => typeof v === "number");
  const velMin = Math.min(...partVelocities);
  const velMax = Math.max(...partVelocities);
  check(
    "unit/velocity",
    velMin < -1 && velMin >= -100 && velMax <= 100,
    `expected a percent in [-100, 100] reaching below -1, got [${velMin}, ${velMax}] — a fraction ` +
      `scale here means weaponSpec's velocity/100 is off by 100x`,
  );
  notes.push(`part velocity range [${velMin}, ${velMax}] (percent, top-level)`);

  const numbersOf = (type: string, key: string) =>
    propsOfType(type)
      .map((p) => p[key])
      .filter((v): v is number => typeof v === "number");
  const loadModifiers = numbersOf("ItemPropertiesMagazine", "loadModifier");
  const malfunctions = numbersOf("ItemPropertiesMagazine", "malfunctionChance");
  const loadRange = [Math.min(...loadModifiers), Math.max(...loadModifiers)];
  const malfRange = [Math.min(...malfunctions), Math.max(...malfunctions)];
  check(
    "unit/loadModifier",
    loadRange[0]! >= -1 && loadRange[1]! <= 1,
    `expected a fraction in [-1, 1], got [${loadRange.join(", ")}] — the Spec panel shows it ×100`,
  );
  check(
    "unit/malfunctionChance",
    malfRange[0]! >= 0 && malfRange[1]! <= 1,
    `expected a fraction in [0, 1], got [${malfRange.join(", ")}] — the Spec panel shows it ×100`,
  );
  notes.push(
    `magazine loadModifier [${loadRange.join(", ")}], malfunctionChance [${malfRange.join(", ")}] (fractions)`,
  );

  // A sight is offered by its greatest magnification, where 1 means it does not magnify.
  const zooms = propsOfType("ItemPropertiesScope").flatMap((p) => {
    const levels = p["zoomLevels"];
    return (Array.isArray(levels) ? levels.flat() : []).filter(
      (v): v is number => typeof v === "number",
    );
  });
  const zoomMin = Math.min(...zooms);
  const zoomMax = Math.max(...zooms);
  check(
    "unit/zoomLevels",
    zoomMin === 1 && zoomMax > 6 && zoomMax <= 100,
    `expected magnifications from 1 up to between 6 and 100, got [${zoomMin}, ${zoomMax}]`,
  );
  notes.push(`scope zoomLevels range [${zoomMin}, ${zoomMax}] (magnification)`);

  const strayStats: string[] = [];
  for (const item of items) {
    const props = item.properties;
    const type = props?.["propertiesType"];
    if (props == null || type === "ItemPropertiesWeapon") continue;
    for (const key of ["fireRate", "effectiveDistance"]) {
      if (props[key] != null) strayStats.push(`${item.id} (${String(type)}) has ${key}`);
    }
    if (type !== "ItemPropertiesBarrel" && props["centerOfImpact"] != null) {
      strayStats.push(`${item.id} (${String(type)}) has centerOfImpact`);
    }
  }
  check(
    "scope/part-stats",
    strayStats.length === 0,
    `weaponSpec reads fireRate and effectiveDistance from the weapon alone, and centerOfImpact ` +
      `from the weapon and its barrel alone; these parts now carry one: ${strayStats.slice(0, 5).join("; ")}`,
  );
  const centers = [
    ...numbersOf("ItemPropertiesWeapon", "centerOfImpact"),
    ...numbersOf("ItemPropertiesBarrel", "centerOfImpact"),
  ];
  check(
    "bounds/centerOfImpact",
    Math.min(...centers) >= 0,
    `expected centerOfImpact >= 0, got ${Math.min(...centers)} — the optimizer's max-accuracy search assumes it`,
  );
  notes.push(
    `centerOfImpact [${Math.min(...centers)}, ${Math.max(...centers)}] cm on weapons and barrels only`,
  );

  // ---- 3. Every fixture still matches upstream --------------------------
  for (const ammo of [PS_545, BT_545, BP_545, M855, M995]) {
    const live = byId[ammo.id]?.properties;
    if (!live) {
      check(`ammo/${ammo.name}`, false, `id ${ammo.id} is gone from upstream`);
      continue;
    }
    checkNumber(
      `ammo/${ammo.name}/penetrationPower`,
      live["penetrationPower"],
      ammo.penetrationPower,
    );
    checkNumber(`ammo/${ammo.name}/damage`, live["damage"], ammo.damage);
    checkNumber(`ammo/${ammo.name}/armorDamage`, live["armorDamage"], ammo.armorDamagePercent);
  }

  for (const armor of [
    PACA_C2,
    MF_UNTAR_C3,
    SIX_B13_C4,
    FORT_DEFENDER_C5,
    HEXGRID_C6,
    ZABRALO_C6,
  ]) {
    const item = byId[armor.id];
    const live = item?.properties;
    if (!live) {
      check(`armor/${armor.name}`, false, `id ${armor.id} is gone from upstream`);
      continue;
    }
    checkNumber(`armor/${armor.name}/class`, live["class"], armor.armorClass);
    checkNumber(`armor/${armor.name}/durability`, live["durability"], armor.maxDurability);
    const materialId = live["material"];
    const destructibility =
      typeof materialId === "string"
        ? doc.data.armorMaterials[materialId]?.destructibility
        : undefined;
    checkNumber(
      `armor/${armor.name}/destructibility`,
      destructibility,
      armor.materialDestructibility,
    );
  }

  const weaponLive = byId[M4A1.id]?.properties;
  if (!weaponLive) {
    check("weapon/M4A1", false, `id ${M4A1.id} is gone from upstream`);
  } else {
    checkNumber("weapon/M4A1/ergonomics", weaponLive["ergonomics"], M4A1.baseErgonomics);
    checkNumber(
      "weapon/M4A1/recoilVertical",
      weaponLive["recoilVertical"],
      M4A1.baseVerticalRecoil,
    );
    checkNumber(
      "weapon/M4A1/recoilHorizontal",
      weaponLive["recoilHorizontal"],
      M4A1.baseHorizontalRecoil,
    );
    checkNumber("weapon/M4A1/weight", byId[M4A1.id]?.weight, M4A1.baseWeight);
    checkNumber("weapon/M4A1/centerOfImpact", weaponLive["centerOfImpact"], M4A1.centerOfImpact);
    checkNumber("weapon/M4A1/deviationCurve", weaponLive["deviationCurve"], M4A1.deviationCurve);
    checkNumber("weapon/M4A1/velocity", byId[M4A1.id]?.velocity, M4A1.velocity);
    checkNumber("weapon/M4A1/fireRate", weaponLive["fireRate"], M4A1.fireRate);
    checkNumber(
      "weapon/M4A1/effectiveDistance",
      weaponLive["effectiveDistance"],
      M4A1.effectiveDistance,
    );
    checkNumber("weapon/M4A1/sightingRange", weaponLive["sightingRange"], M4A1.sightingRange);
    const ammoId = weaponLive["defaultAmmo"];
    const ammo = typeof ammoId === "string" ? byId[ammoId]?.properties : undefined;
    checkNumber(
      "weapon/M4A1/defaultAmmo/initialSpeed",
      ammo?.["initialSpeed"],
      M4A1.defaultAmmo?.initialSpeed ?? Number.NaN,
    );
  }

  for (const mod of [CQR_GRIP, UBR_GEN2_STOCK, VP09_MUZZLE_BRAKE, AR15_BARREL_10_3, HAMR_SCOPE]) {
    const item = byId[mod.id];
    const live = item?.properties;
    if (!live) {
      check(`mod/${mod.name}`, false, `id ${mod.id} is gone from upstream`);
      continue;
    }
    checkNumber(`mod/${mod.name}/ergonomics`, live["ergonomics"], mod.ergonomicsDelta);
    checkNumber(`mod/${mod.name}/recoilModifier`, live["recoilModifier"], mod.recoilModifier);
    checkNumber(`mod/${mod.name}/accuracyModifier`, live["accuracyModifier"], mod.accuracyModifier);
    checkNumber(`mod/${mod.name}/weight`, item?.weight, mod.weight);
    checkNumber(`mod/${mod.name}/velocity`, item?.velocity, mod.velocity);
    checkNumber(`mod/${mod.name}/centerOfImpact`, live["centerOfImpact"] ?? 0, mod.centerOfImpact);
    if (mod.deviationMax !== null) {
      checkNumber(`mod/${mod.name}/deviationMax`, live["deviationMax"], mod.deviationMax);
    }
    if (mod.sightingRange !== null) {
      checkNumber(`mod/${mod.name}/sightingRange`, live["sightingRange"], mod.sightingRange);
    }
  }

  await checkSelectorsAcceptLiveDocument();
  // Translations required, exactly as the release build reads them.
  const client = createTarkovClient(API_BASE, undefined, undefined, { requireTranslations: true });
  const documents = await fetchQuestDocuments(client);
  checkAmmoData(documents, checkBuilderSnapshot(documents));
  const quests = checkQuestData(documents);
  if (quests !== null) checkHideoutData(documents, quests);
  await checkMapData(documents);
  checkFleaMarket(documents.items);

  report();
}

/**
 * The ammo and armor pickers still find their items in the live document.
 *
 * The checks above compare individual FIELDS against upstream. This runs the real fetchers,
 * which means the real Zod schemas: each drops any item that fails a strict per-item parse and
 * keeps going, so a renamed or retyped field doesn't error — it silently empties a picker.
 * The thresholds are deliberately far below today's counts — this is a "the selector still
 * works at all" check, not a census.
 */
async function checkSelectorsAcceptLiveDocument(): Promise<void> {
  const client = createTarkovClient(API_BASE);
  const minimums = { ammo: 50, armor: 20 } as const;
  const [ammo, armor] = await Promise.all([fetchAmmoList(client), fetchArmorList(client)]);
  const counts = { ammo: ammo.length, armor: armor.length };
  for (const [name, minimum] of Object.entries(minimums)) {
    const actual = counts[name as keyof typeof counts];
    check(
      `selector/${name}`,
      actual >= minimum,
      `only ${actual} items survived the schema (expected at least ${minimum}) — a field upstream ` +
        `renamed or retyped makes safeParse drop rows silently, which reaches users as an empty picker`,
    );
  }
  notes.push(`selectors parsed: ${counts.ammo} ammo, ${counts.armor} armor`);
}

/** Gzip at the level the budget is measured at, which is what Cloudflare's edge serves. */
const edgeGzip = (text: string): number =>
  gzipSync(text, { level: SNAPSHOT_BUDGET.gzipLevel }).length;

/**
 * The Builder snapshot still generates from the live documents, and still fits its budget.
 *
 * This is the same strict generator, with the same floors (`UPSTREAM_FLOORS`) and size
 * budget (`SNAPSHOT_BUDGET`), that the release deploy runs (`apps/web/scripts/
 * builder-snapshot.ts`): every problem it reports here would fail that deploy. Checking on a
 * schedule finds it before a release does.
 */

function checkBuilderSnapshot(documents: SnapshotDocuments): BuilderSnapshot | null {
  let generated: ReturnType<typeof buildBuilderSnapshot>;
  try {
    generated = buildBuilderSnapshot(documents, "upstream");
  } catch (error) {
    if (!(error instanceof SnapshotDriftError)) throw error;
    for (const problem of error.problems) check("snapshot", false, problem);
    return null;
  }
  const { snapshot, prices } = generated;
  // The floors are enforced inside generation, which reports them as drift above.
  const text = JSON.stringify(packSnapshot(snapshot));
  const raw = Buffer.byteLength(text);
  const gzip = edgeGzip(text);
  const kb = (bytes: number) => `${(bytes / 1024).toFixed(0)} KB`;
  check(
    "snapshot/size",
    gzip <= SNAPSHOT_BUDGET.gzipBytes && raw <= SNAPSHOT_BUDGET.rawBytes,
    `builder-snapshot.json is ${kb(raw)} raw / ${kb(gzip)} gzip, over the budget of ` +
      `${kb(SNAPSHOT_BUDGET.rawBytes)} raw / ${kb(SNAPSHOT_BUDGET.gzipBytes)} gzip`,
  );
  const startedAt = performance.now();
  parseBuilderSnapshot(JSON.parse(text));
  const parseMs = performance.now() - startedAt;
  const pricesText = JSON.stringify(prices);
  notes.push(
    `builder snapshot: ${snapshot.weapons.length} weapons, ${snapshot.parts.length} parts, ` +
      `${kb(raw)} raw, ${kb(gzip)} gzip, parsed and unpacked in ${parseMs.toFixed(1)} ms ` +
      `(budget ${kb(SNAPSHOT_BUDGET.rawBytes)} raw / ${kb(SNAPSHOT_BUDGET.gzipBytes)} gzip; ` +
      `headroom ${kb(SNAPSHOT_BUDGET.rawBytes - raw)} raw, ${kb(SNAPSHOT_BUDGET.gzipBytes - gzip)} gzip)`,
  );
  notes.push(
    `builder prices: ${kb(Buffer.byteLength(pricesText))} raw, ` +
      `${kb(edgeGzip(pricesText))} gzip; data as of ${snapshot.dataAsOf}`,
  );
  checkQuestGating(snapshot);
  // Presets are checked against the weapons and parts the Builder actually reads: the snapshot.
  const weapons = snapshotWeaponList(snapshot, prices.prices);
  const catalog = snapshotPartCatalog(snapshot, prices.prices);
  checkPresets(documents.items, snapshot.presets, weapons, catalog);
  const presets = snapshotWeaponPresets(snapshot, prices.prices);
  checkSlotGraphBounds(documents.items, weapons, catalog, presets);
  checkRecoilFloor(snapshot, prices.prices, weapons, catalog);
  return snapshot;
}

/** A served file still fits its budget. Returns its sizes, for a note. */
function checkSize(
  name: string,
  text: string,
  budget: { readonly rawBytes: number; readonly gzipBytes: number },
): string {
  const raw = Buffer.byteLength(text);
  const gzip = edgeGzip(text);
  const kb = (bytes: number) => `${(bytes / 1024).toFixed(0)} KB`;
  const sizes =
    `${kb(raw)} raw / ${kb(gzip)} gzip, budget ` +
    `${kb(budget.rawBytes)} raw / ${kb(budget.gzipBytes)} gzip`;
  check(
    `${name}/size`,
    gzip <= budget.gzipBytes && raw <= budget.rawBytes,
    `${name}.json is over its budget: ${sizes}`,
  );
  return sizes;
}

/**
 * `quests.json` still generates from the live documents, above its floors (`QUEST_FLOORS`), and
 * still fits its budget: the same generator and limits the release deploy runs. What only costs
 * some wording is noted. Returns the data, or `null` when it does not generate.
 */
function checkQuestData(documents: QuestDocuments): QuestData | null {
  let data: ReturnType<typeof buildQuestData>;
  try {
    data = buildQuestData(documents, "upstream", (text) => notes.push(`quests: ${text}`));
  } catch (error) {
    if (!(error instanceof SnapshotDriftError)) throw error;
    for (const problem of error.problems) check("quests", false, problem);
    return null;
  }
  const text = JSON.stringify(packQuestData(data));
  check(
    "quests/packed",
    JSON.stringify(parseQuestData(JSON.parse(text)).quests.map((q) => [q.id, q.wiki])) ===
      JSON.stringify(data.quests.map((q) => [q.id, q.wiki])),
    "the served file does not unpack to the quests it was made from",
  );
  const steps = data.quests.flatMap((quest) => quest.steps);
  notes.push(
    `quest data: ${data.quests.length} quests, ${steps.length} steps, ` +
      `${Object.keys(data.items).length} items; ${checkSize("quests", text, QUEST_BUDGET)}`,
  );
  return data;
}

/**
 * `hideout.json` still generates from the live documents, above its floors (`HIDEOUT_FLOORS`),
 * and still fits its budget: the same generator and limits the release deploy runs. A bonus
 * without words is noted.
 */
function checkHideoutData(documents: AmmoDocuments, { quests }: QuestData): void {
  let data: ReturnType<typeof buildHideoutData>;
  try {
    data = buildHideoutData(documents, quests, "upstream", (text) =>
      notes.push(`hideout: ${text}`),
    );
  } catch (error) {
    if (!(error instanceof SnapshotDriftError)) throw error;
    for (const problem of error.problems) check("hideout", false, problem);
    return;
  }
  const text = JSON.stringify(packHideoutData(data));
  check(
    "hideout/packed",
    isDeepStrictEqual(parseHideoutData(JSON.parse(text)), data),
    "the served file does not unpack to the data it was made from",
  );
  notes.push(
    `hideout data: ${data.stations.length} stations, ${data.crafts.length} crafts, ` +
      `${Object.keys(data.items).length} items; ${checkSize("hideout", text, HIDEOUT_BUDGET)}`,
  );
}

/**
 * `maps.json` still generates from the live documents of every mode, above its floors
 * (`MAP_FLOORS`), and still fits its budget: the same generator and limits the release deploy runs.
 * A hand-kept note that matches nothing any more is noted.
 */
async function checkMapData(documents: QuestDocuments): Promise<void> {
  const modes = await fetchMapDocuments((mode) =>
    createTarkovClient(`${UPSTREAM}/${MODE_PATHS[mode]}/`, undefined, undefined, {
      requireTranslations: true,
    }),
  );
  let data: ReturnType<typeof buildMapData>;
  try {
    data = buildMapData(documents, modes, "upstream", (text) => notes.push(`maps: ${text}`));
  } catch (error) {
    if (!(error instanceof SnapshotDriftError)) throw error;
    for (const problem of error.problems) check("maps", false, problem);
    return;
  }
  const text = JSON.stringify(packMapData(data));
  check(
    "maps/packed",
    isDeepStrictEqual(parseMapData(JSON.parse(text)), data),
    "the served file does not unpack to the data it was made from",
  );
  notes.push(
    `map data: ${data.maps.length} maps, ${Object.keys(data.places).length} quest steps with a ` +
      `place; ${checkSize("maps", text, MAP_BUDGET)}`,
  );
}

/** The flea market still opens when the site says, and takes the fee the site works out. */
function checkFleaMarket({ fleaMarket }: ItemsDocument): void {
  const market = (fleaMarket ?? {}) as Record<string, unknown>;
  for (const [field, ours] of [
    ["minPlayerLevel", FLEA_LEVEL],
    ["sellOfferFeeRate", FLEA_FEE_RATE],
    ["sellRequirementFeeRate", FLEA_FEE_RATE],
  ] as const) {
    const theirs = market[field];
    check(`flea/${field}`, theirs === ours, `the site has ${ours}, upstream ${String(theirs)}`);
  }
}

/**
 * `ammo.json` still generates from the live documents, above its floors (`AMMO_FLOORS`), and
 * still fits its budget: the same generator and limits the release deploy runs. Every quest
 * behind a round a profile's traders sell is one the snapshot lists, so it can be marked done.
 */
function checkAmmoData(documents: AmmoDocuments, snapshot: BuilderSnapshot | null): void {
  let data: ReturnType<typeof buildAmmoData>;
  try {
    data = buildAmmoData(documents, "upstream");
  } catch (error) {
    if (!(error instanceof SnapshotDriftError)) throw error;
    for (const problem of error.problems) check("ammo", false, problem);
    return;
  }
  const text = JSON.stringify(data);
  parseAmmoData(JSON.parse(text));
  const sizes = checkSize("ammo", text, AMMO_BUDGET);
  const sources = data.rounds.flatMap((round) => round.sources);
  if (snapshot !== null) {
    const listed = new Set(snapshot.tasks.map((t) => t.normalizedName));
    const gating = new Set(
      sources.flatMap((s) => (opensToProfile(s) && s.quest ? [s.quest.normalizedName] : [])),
    );
    const unlisted = [...gating].filter((quest) => !listed.has(quest));
    check(
      "ammo/quest-gating",
      gating.size > 0 && unlisted.length === 0,
      `of ${gating.size} quests behind a trader's round, these are not listed: ${unlisted.join(", ")}`,
    );
    notes.push(
      `ammo quests: ${gating.size} gate a trader's round, all but ${unlisted.length} listed`,
    );
  }
  const count = (kind: string) => sources.filter((s) => s.kind === kind).length;
  notes.push(
    `ammo data: ${data.rounds.length} rounds (${count("cash")} trader offers, ` +
      `${count("barter")} barters, ${count("craft")} crafts), ${data.vests.length} vests, ` +
      `${data.plates.length} plates, ${data.guns.length} guns; ${sizes}`,
  );
}

/**
 * The snapshot's task list is the quests its offers are gated by, the Gunsmith quests and the
 * ones before those: the profile editor lists those, and TarkovTracker sync keeps only those.
 * The floors on quest-gated offers and Gunsmith quests, and the ceiling on listed quests, run
 * inside generation.
 */
function checkQuestGating(snapshot: BuilderSnapshot): void {
  const gated = Object.values(snapshot.offers)
    .flat()
    .flatMap((o) =>
      o.kind !== "flea" && o.vendor.taskUnlock !== null ? [o.vendor.taskUnlock] : [],
    );
  const gating = new Set(gated.map((q) => q.normalizedName));
  const listed = new Set(snapshot.tasks.map((t) => t.normalizedName));
  const unlisted = [...gating].filter((q) => !listed.has(q));
  // The Gunsmith quests' own order is followed to its start by the generator; here it is enough
  // that every quest a Gunsmith quest names is one the profile can record.
  const { quests } = snapshot.gunsmith;
  const named = quests.flatMap((q) => [q.normalizedName, ...q.after.map((a) => a.quest)]);
  unlisted.push(...named.filter((q) => !listed.has(q)));
  check(
    "snapshot/quest-gating",
    unlisted.length === 0,
    `quests that gate an offer or a Gunsmith quest but are not listed: ${unlisted.join(", ")}`,
  );
  notes.push(
    `quest gating: ${gating.size} quests gate ${gated.length} offers ` +
      `(floor ${UPSTREAM_FLOORS.questOffers} offers); ${quests.length} Gunsmith quests ` +
      `(floor ${UPSTREAM_FLOORS.gunsmithQuests}); ${listed.size} quests listed (at most ${COMPLETED_QUESTS_CAP})`,
  );
}

/**
 * Every weapon preset in the snapshot reproduces upstream's own preset ergonomics and recoil —
 * the stat oracle (#220), over the whole document rather than the six presets the unit test
 * pins.
 *
 * Upstream's preset stats count each DISTINCT part once, while the Builder counts every physical
 * part (a preset listing 3× rail has three rails). So the oracle is checked over distinct parts,
 * and the presets where the per-part figure differs are counted, not failed.
 */
function checkPresets(
  doc: ItemsDocument,
  byWeapon: BuilderSnapshot["presets"],
  weapons: readonly WeaponListItem[],
  parts: readonly AttachablePart[],
): void {
  // Placement failures and the preset floors are drift inside generation, reported above.
  const graph = buildSlotGraph(doc);
  const byId = partsById(parts);
  const weaponById = new Map(weapons.map((w) => [w.id, w]));
  let placed = 0;
  let perPartMatches = 0;
  const invalid: string[] = [];
  let moaChecked = 0;
  const misses: string[] = [];
  const moaMisses: string[] = [];
  for (const [weaponId, presets] of Object.entries(byWeapon)) {
    const weapon = weaponById.get(weaponId);
    if (weapon === undefined) {
      misses.push(`${weaponId}: weapon not in the weapon list`);
      continue;
    }
    const tree = selectWeaponTree(doc, weaponId, graph);
    for (const preset of presets) {
      placed += 1;
      const stats = presetRecordSchema.parse(doc.items[preset.id]).properties;
      const resolved = resolveBuild(tree, preset.attachments, byId);
      const { placed: entries, orphaned: missing } = resolved;
      // An official preset is a build the game itself assembles: if the build core finds a
      // clash or an empty required slot in one, the rule (or upstream's data) is wrong, and the
      // Builder would flag every player who starts from that preset.
      if (resolved.conflicts.length > 0 || resolved.missingRequired.length > 0) {
        invalid.push(
          `${preset.id} ${preset.shortName}: ` +
            [
              ...resolved.conflicts.map(
                (c) => `${c.a.itemId}@${c.a.path} × ${c.b.itemId}@${c.b.path}`,
              ),
              ...resolved.missingRequired.map((slot) => `${slot.path} empty`),
            ].join(", "),
        );
      }
      const distinct = [...new Map(entries.map((e) => [e.part.id, e.part])).values()];
      const matches = (spec: ReturnType<typeof weaponSpec>) =>
        Math.abs(spec.ergonomics - stats.ergonomics) < 1e-6 &&
        Math.abs(spec.verticalRecoil - stats.recoilVertical) <= 0.5 &&
        Math.abs(spec.horizontalRecoil - stats.recoilHorizontal) <= 0.5;
      const base = adaptWeapon(weapon);
      const distinctSpec = weaponSpec(base, distinct.map(adaptMod));
      if (missing.length > 0 || !matches(distinctSpec)) {
        misses.push(
          `${preset.id} ${preset.shortName}: upstream ergo ${stats.ergonomics} ` +
            `V ${stats.recoilVertical} H ${stats.recoilHorizontal}, distinct parts give ` +
            `${distinctSpec.ergonomics.toFixed(2)} / ${distinctSpec.verticalRecoil.toFixed(2)} / ` +
            `${distinctSpec.horizontalRecoil.toFixed(2)}, ${missing.length} missing`,
        );
      }
      // MOA: upstream's `moa` leaves accuracy modifiers out, so the Builder's figure is that
      // times (1 − Σ accuracyModifier) over the same distinct parts. The (1 − Σ) factor itself
      // has no upstream oracle; this pins the rest. 0.006 covers upstream's 2-decimal rounding.
      const accuracySum = distinct.reduce((sum, p) => sum + adaptMod(p).accuracyModifier, 0);
      const expectedMoa = stats.moa * (1 - accuracySum);
      moaChecked += 1;
      if (missing.length > 0 || Math.abs(distinctSpec.accuracy - expectedMoa) > 0.006) {
        moaMisses.push(
          `${preset.id} ${preset.shortName}: upstream moa ${stats.moa} × (1 − ${accuracySum.toFixed(3)}) ` +
            `= ${expectedMoa.toFixed(3)}, the Builder gives ${distinctSpec.accuracy.toFixed(3)}`,
        );
      }
      if (
        matches(
          weaponSpec(
            base,
            entries.map((e) => adaptMod(e.part)),
          ),
        )
      )
        perPartMatches += 1;
    }
  }
  check(
    "presets/oracle",
    misses.length === 0,
    `${misses.length} preset(s) disagree with upstream's own stats: ${misses.slice(0, 5).join("; ")}`,
  );
  check(
    "presets/valid",
    invalid.length === 0,
    `${invalid.length} preset(s) hold a clash or an empty required slot: ${invalid.slice(0, 5).join("; ")}`,
  );
  check(
    "presets/moa",
    moaMisses.length === 0,
    `${moaMisses.length} preset(s) disagree with upstream's moa: ${moaMisses.slice(0, 5).join("; ")}`,
  );
  notes.push(
    `presets: ${placed} placed on ${Object.keys(byWeapon).length} weapons; ` +
      `${placed - misses.length} match upstream over distinct parts, ${perPartMatches} also ` +
      `counting every physical part; MOA ${moaChecked - moaMisses.length}/${moaChecked} within 0.006; ` +
      `${placed - invalid.length}/${placed} with no clash and every required slot filled`,
  );
}

/**
 * The most of `value` any build of a weapon can collect: per slot, the best of leaving it empty
 * or fitting one allowed item (its own value plus the best of its sub-slots), summed over slots.
 * Conflicts are ignored, so it over-estimates if anything.
 */
function slotGraphMaximum(
  graph: ReturnType<typeof buildSlotGraph>,
  value: (itemId: string) => number,
): (weaponId: string) => number {
  const memo = new Map<string, number>();
  const maximum = (ownerId: string, visiting: Set<string>): number => {
    const hit = memo.get(ownerId);
    if (hit !== undefined) return hit;
    if (visiting.has(ownerId)) return 0;
    visiting.add(ownerId);
    let total = 0;
    for (const slot of graph.owners[ownerId]?.slots ?? []) {
      let best = 0;
      for (const id of slot.allowedItemIds) {
        best = Math.max(best, value(id) + maximum(id, visiting));
      }
      total += best;
    }
    visiting.delete(ownerId);
    memo.set(ownerId, total);
    return total;
  };
  return (weaponId) => maximum(weaponId, new Set());
}

/**
 * Facts `weaponSpec`'s MOA and the optimizer rest on, over every weapon's slot graph with conflicts
 * ignored (so a weapon passes only if no chain of allowed items breaks them):
 *
 * - no weapon can mount two barrels — a build's dispersion is the weapon's plus ONE barrel's,
 *   and the optimizer throws on a slot graph where a build could hold two;
 * - the summed `accuracyModifier` of any build lies in (-1, 1) — so no build's MOA is negative,
 *   and a build whose MOA is 0 whatever its modifiers beats every other, which the optimizer
 *   takes as given (`packages/optimizer/src/solve.ts`);
 * - no build holds more parts, or sums to more recoil either way, than the one number
 *   `leastRecoil` ranks builds by has room for, and none costs as much as it counts an unknown
 *   price for (`PACKED_LIMITS`): every item at its dearest known offer, as some profile may pay.
 */
function checkSlotGraphBounds(
  doc: ItemsDocument,
  weapons: readonly WeaponListItem[],
  parts: readonly AttachablePart[],
  presets: ReturnType<typeof snapshotWeaponPresets>,
): void {
  const graph = buildSlotGraph(doc);
  const byId = partsById(parts);
  const accuracy = (id: string) => {
    const part = byId.get(id);
    return part === undefined ? 0 : adaptMod(part).accuracyModifier;
  };
  const barrels = slotGraphMaximum(graph, (id) =>
    byId.get(id)?.properties.propertiesType === "ItemPropertiesBarrel" ? 1 : 0,
  );
  const highest = slotGraphMaximum(graph, accuracy);
  const lowest = slotGraphMaximum(graph, (id) => -accuracy(id));

  const over = weapons.filter((w) => barrels(w.id) > 1);
  const most = Math.max(0, ...weapons.map((w) => barrels(w.id)));
  check(
    "bounds/barrels-per-weapon",
    over.length === 0,
    `${over.length} weapon(s) can mount more than one barrel: ` +
      `${over
        .slice(0, 5)
        .map((w) => w.shortName)
        .join(", ")}`,
  );
  notes.push(`barrels: at most ${most} per weapon over ${weapons.length} weapons`);

  const sumMax = Math.max(0, ...weapons.map((w) => highest(w.id)));
  const sumMin = -Math.max(0, ...weapons.map((w) => lowest(w.id)));
  check(
    "bounds/accuracy-sum",
    sumMax < 1 && sumMin > -1,
    `a build's summed accuracyModifier can reach [${sumMin}, ${sumMax}], outside (-1, 1) — ` +
      `a build's MOA could go negative, which the optimizer's max-accuracy search assumes it cannot`,
  );
  notes.push(
    `summed accuracyModifier per build within [${sumMin.toFixed(3)}, ${sumMax.toFixed(3)}] (conflicts ignored)`,
  );

  const recoil = (id: string) => {
    const part = byId.get(id);
    return part === undefined ? 0 : adaptMod(part).recoilModifier;
  };
  const dearest = (offers: readonly { priceRUB: number | null }[] | null | undefined) =>
    Math.max(0, ...(offers ?? []).map((offer) => offer.priceRUB ?? 0));
  const gun = (w: WeaponListItem) =>
    Math.max(dearest(w.buyFor), ...(presets[w.id] ?? []).map((p) => dearest(p.buyFor)));
  const reaches = (
    value: (id: string) => number,
    limit: number,
    own: (weapon: WeaponListItem) => number = () => 0,
  ) => {
    const maximum = slotGraphMaximum(graph, value);
    const all = weapons.map((w) => ({ name: w.shortName, value: own(w) + maximum(w.id) }));
    const over = all.filter((w) => w.value > limit).map((w) => w.name);
    const most = all.reduce((a, b) => (b.value > a.value ? b : a));
    return { over, most: `${Number(most.value.toFixed(4))} (${most.name})` };
  };
  for (const [what, value, limit, own] of [
    ["parts", (id: string) => (byId.has(id) ? 1 : 0), PACKED_LIMITS.parts],
    ["recoil up", recoil, PACKED_LIMITS.recoil],
    ["recoil down", (id: string) => -recoil(id), PACKED_LIMITS.recoil],
    // A sum equal to the price limit would already tie with an unknown price.
    ["roubles", (id: string) => dearest(byId.get(id)?.buyFor), PACKED_LIMITS.price - 1, gun],
  ] as const) {
    const { over, most } = reaches(value, limit, own);
    check(
      `bounds/packed-${what.replace(" ", "-")}`,
      over.length === 0,
      `${over.length} weapon(s) can pass leastRecoil's limit of ${limit}, up to ${most}: ` +
        over.slice(0, 5).join(", "),
    );
    notes.push(`${what} per build: at most ${most} of ${limit} (conflicts ignored)`);
  }
}

const LL4: PlayerProfile = {
  mode: "basic",
  traders: { prapor: 4, therapist: 4, skier: 4, peacekeeper: 4, mechanic: 4, ragman: 4, jaeger: 4 },
  flea: true,
  level: 79,
};

/**
 * `weaponSpec` applies a build's recoil as `1 + Σ recoilModifier` with no floor. That is only
 * sound while no valid build takes it to 0 or below, and only the exact min-recoil optimizer
 * can say how low a valid build goes: summing each slot's best part reaches below 0, but
 * conflicts keep every real build above it. So this runs the optimizer — the Builder's own,
 * conflicts, required slots and all — for min recoil on every weapon, on an LL4 profile and in
 * theorycraft, and fails if any build's multiplier is not above 0. A theorycraft run that
 * finds no build fails too, unless nothing sells the weapon. Running every weapon also
 * proves the slot graph acyclic, which the optimizer requires (it throws on a cycle).
 */
function checkRecoilFloor(
  snapshot: BuilderSnapshot,
  table: BuilderPrices["prices"],
  weapons: readonly WeaponListItem[],
  parts: readonly AttachablePart[],
): void {
  const byId = partsById(parts);
  const presets = snapshotWeaponPresets(snapshot, table);
  const started = performance.now();
  let floor: { multiplier: number; at: string } | null = null;
  let slowest = { ms: 0, at: "" };
  const refused = new Map<string, number>();
  for (const weapon of weapons) {
    const tree = snapshotWeaponTree(snapshot, weapon.id);
    for (const [gateName, gate] of [
      ["LL4", LL4],
      ["theorycraft", null],
    ] as const) {
      const at = `${weapon.shortName} (${gateName})`;
      const t = performance.now();
      const result = optimize({
        weapon: adaptWeapon(weapon),
        weaponItem: weapon,
        presets: presets[weapon.id] ?? [],
        slotTree: tree,
        parts,
        constraints: { profile: gate, pinnedSlots: new Map() },
        objective: "min-recoil",
        // Generous: this checks the floor, not the Builder's 2 s safety net.
        timeoutMs: 30_000,
      });
      const ms = performance.now() - t;
      if (ms > slowest.ms) slowest = { ms, at };
      if (!result.ok) {
        refused.set(result.reason, (refused.get(result.reason) ?? 0) + 1);
        check(
          "optimizer/min-recoil",
          result.reason !== "timeout" && (gate !== null || result.reason === "weapon-unavailable"),
          `${at}: no build (${result.reason}${"message" in result ? `: ${result.message}` : ""})`,
        );
        continue;
      }
      const placed = resolveBuild(tree, result.build.attachments, byId).placed;
      const multiplier = 1 + placed.reduce((sum, p) => sum + adaptMod(p.part).recoilModifier, 0);
      if (floor === null || multiplier < floor.multiplier) floor = { multiplier, at };
    }
  }
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  check(
    "bounds/recoil-floor",
    floor !== null && floor.multiplier > 0,
    `the lowest recoil multiplier a valid build reaches is ${floor?.multiplier ?? "unknown"} ` +
      `(${floor?.at ?? "no build"}), and weaponSpec applies it unfloored`,
  );
  notes.push(
    `recoil multiplier floor ${floor?.multiplier.toFixed(3) ?? "none"} (${floor?.at ?? "no build"}), ` +
      `exact min-recoil over ${weapons.length} weapons × LL4 and theorycraft in ${seconds} s, ` +
      `slowest ${slowest.ms.toFixed(0)} ms (${slowest.at})` +
      (refused.size > 0
        ? `; no build: ${[...refused].map(([reason, n]) => `${n} ${reason}`).join(", ")}`
        : ""),
  );
}

function report(): void {
  for (const note of notes) process.stdout.write(`  · ${note}\n`);
  if (failures.length === 0) {
    process.stdout.write(`\n✓ upstream contract holds (${notes.length} invariants recorded)\n`);
    return;
  }
  process.stderr.write(`\n✗ ${failures.length} contract violation(s):\n`);
  for (const failure of failures) process.stderr.write(`  - ${failure}\n`);
  process.stderr.write(
    `\nA failure here means upstream moved, not that a test is flaky. Re-run the audit in\n` +
      `docs/operations/data-api-audit.md ("How to re-run this audit") before changing any fixture.\n`,
  );
  process.exit(1);
}

await main();
