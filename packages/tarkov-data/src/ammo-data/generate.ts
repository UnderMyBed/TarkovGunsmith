import { z } from "zod";
import type { TarkovJsonClient } from "../client.js";
import { newestUpdated } from "../prices/table.js";
import type { CraftsDocument, HideoutDocument } from "../queries/documents.js";
import { isBuildableWeapon, weaponRecordSchema } from "../queries/weaponList.js";
import { fetchSnapshotDocuments } from "../snapshot/generate.js";
import {
  byId,
  checkDocuments,
  checkItemNames,
  collectProblems,
  floorProblems,
  isRecord,
  propertiesTypeOf,
  resolveDefaultAmmo,
} from "../snapshot/records.js";
import type { SnapshotSource } from "../snapshot/types.js";
import { readArmor } from "./armor.js";
import { AMMO_FLOORS } from "./limits.js";
import { namedItemSchema, read, type AmmoDocuments } from "./read.js";
import { ammoWithoutFigures, roundIds } from "./rounds.js";
import { sourceReader } from "./sources.js";
import {
  AMMO_DATA_SCHEMA,
  type AmmoData,
  type AmmoGun,
  type AmmoRound,
  type AmmoSource,
} from "./types.js";

/** Fetch the documents the ammo data needs, translations merged. */
export async function fetchAmmoDocuments(client: TarkovJsonClient): Promise<AmmoDocuments> {
  const [shared, crafts, hideout] = await Promise.all([
    fetchSnapshotDocuments(client),
    client.fetchResource<CraftsDocument>("crafts"),
    client.fetchResource<HideoutDocument>("hideout"),
  ]);
  return { ...shared, crafts, hideout };
}

const roundSchema = namedItemSchema.extend({
  properties: z.object({
    caliber: z.string().min(1),
    ammoType: z.string().min(1),
    damage: z.number(),
    penetrationPower: z.number(),
    armorDamage: z.number(),
    projectileCount: z.number().int().positive(),
    fragmentationChance: z.number(),
    recoilModifier: z.number(),
    accuracyModifier: z.number(),
    initialSpeed: z.number(),
    lightBleedModifier: z.number(),
    heavyBleedModifier: z.number(),
  }),
});

const gunSchema = weaponRecordSchema
  .pick({ id: true, name: true, shortName: true })
  .extend({ properties: z.object({ defaultAmmo: z.string() }) });

/**
 * Build the Ammo page's data from the upstream documents.
 *
 * Strict like the Builder snapshot: every round, every offer, barter and craft that gives one,
 * what those take, every vest that protects the chest, every plate those take and every
 * buildable gun must parse, and every id they name must resolve. Every problem is collected into
 * one {@link SnapshotDriftError}. Built from `upstream`, it must also meet {@link AMMO_FLOORS}.
 */
export function buildAmmoData(docs: AmmoDocuments, source: SnapshotSource): AmmoData {
  const { fail, throwIfProblems } = collectProblems();
  checkDocuments(docs, fail);
  if (!Array.isArray(docs.crafts)) fail("crafts: expected an array");
  if (!isRecord(docs.hideout)) fail("hideout: expected an id-keyed object");
  throwIfProblems();
  const items = docs.items.items;

  const dataAsOf = newestUpdated(items);
  if (dataAsOf === null) fail("items: no item carries an `updated` timestamp");

  for (const id of ammoWithoutFigures(items)) fail(`items/${id}: is ammo and has no properties`);
  const ids = roundIds(items);
  const { sourcesOf, toolCount } = sourceReader(docs, (id) => ids.has(id), fail);
  const rounds: AmmoRound[] = [];
  for (const id of ids) {
    const sources = sourcesOf(id);
    const round = read(roundSchema, items[id], `items/${id}`, fail);
    if (round === null) continue;
    checkItemNames(round, fail);
    const { shortName, name, properties: p } = round;
    rounds.push({
      id,
      shortName,
      name,
      caliber: p.caliber,
      kind: p.ammoType,
      damage: p.damage,
      penetration: p.penetrationPower,
      armorDamage: p.armorDamage,
      projectiles: p.projectileCount,
      fragmentation: p.fragmentationChance,
      recoil: p.recoilModifier,
      accuracy: p.accuracyModifier,
      speed: p.initialSpeed,
      lightBleed: p.lightBleedModifier,
      heavyBleed: p.heavyBleedModifier,
      sources,
    });
  }

  const { vests, rigCount, plates } = readArmor(docs, fail);

  // A gun's caliber is its default ammo's: upstream files the PP-9 Klin under a caliber that no
  // round has. The RShG-2 is left out, because upstream publishes no figures for its rocket.
  const caliberOf = new Map(rounds.map((r) => [r.id, r.caliber]));
  const guns: AmmoGun[] = [];
  for (const [id, raw] of Object.entries(items)) {
    if (propertiesTypeOf(raw) !== "ItemPropertiesWeapon") continue;
    const types = (raw as { types?: unknown }).types;
    if (Array.isArray(types) && !isBuildableWeapon({ types: types as string[] })) continue;
    const gun = read(gunSchema, raw, `items/${id}`, fail);
    if (gun === null) continue;
    checkItemNames(gun, fail);
    const ammo = resolveDefaultAmmo(items, gun.properties.defaultAmmo);
    if (typeof ammo === "string") fail(`items/${id}: ${ammo}`);
    const caliber = ammo === null || typeof ammo === "string" ? undefined : caliberOf.get(ammo.id);
    if (caliber !== undefined) {
      guns.push({ id, shortName: gun.shortName, name: gun.name, caliber });
    }
  }

  if (source === "upstream") {
    const sources = rounds.flatMap((r) => r.sources);
    const count = (matches: (source: AmmoSource) => boolean) => sources.filter(matches).length;
    const ofKind = (kind: AmmoSource["kind"]) => count((s) => s.kind === kind);
    const priced = (kind: AmmoSource["kind"]) =>
      count((s) => s.kind === kind && s.priceRUB !== null && s.priceRUB > 0);
    const counts = {
      rounds: rounds.length,
      cashSources: priced("cash"),
      barterSources: ofKind("barter"),
      craftSources: ofKind("craft"),
      pricedCrafts: priced("craft"),
      traderQuests: count((s) => s.kind !== "craft" && s.quest !== null),
      craftQuests: count((s) => s.kind === "craft" && s.quest !== null),
      craftTools: toolCount,
      softVests: vests.filter((v) => v.soft !== null).length,
      plateVests: vests.filter((v) => v.plates.length > 0).length,
      rigs: rigCount,
      bodyArmor: vests.length - rigCount,
      plates: plates.length,
      guns: guns.length,
    };
    floorProblems(counts, AMMO_FLOORS).forEach(fail);
  }
  throwIfProblems();

  return {
    schema: AMMO_DATA_SCHEMA,
    source,
    dataAsOf: dataAsOf!, // null has already failed the build above
    rounds: rounds.sort(byId),
    vests: vests.sort(byId),
    plates,
    guns: guns.sort(byId),
  };
}
