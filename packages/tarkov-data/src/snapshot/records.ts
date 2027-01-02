import type { z } from "zod";
import { barterSchema, type Barter } from "../queries/barters.js";
import type { BartersDocument, ItemsDocument, TasksDocument } from "../queries/documents.js";
import { taskListItemSchema, type TaskListItem } from "../queries/tasks.js";
import {
  traderListItemSchema,
  type TraderListItem,
  type TradersDocument,
} from "../queries/traders.js";
import { defaultAmmoSchema, type SnapshotDefaultAmmo } from "../queries/weaponList.js";

/**
 * What the strict generators share: reading the upstream documents record by record, and
 * collecting everything wrong with them.
 */

/** The translated upstream documents a snapshot is built from. */
export interface SnapshotDocuments {
  readonly items: ItemsDocument;
  readonly tasks: TasksDocument;
  readonly traders: TradersDocument;
  readonly barters: BartersDocument;
}

/** Reports one problem, as one line. */
export type Fail = (line: string) => void;

/**
 * Upstream no longer matches what the site reads. `problems` lists every record that
 * failed, one line each, so a single failed deploy shows the whole extent of the drift.
 */
export class SnapshotDriftError extends Error {
  override name = "SnapshotDriftError";
  constructor(readonly problems: readonly string[]) {
    // A renamed field upstream fails thousands of records alike; the first lines name it.
    const shown = problems.slice(0, MESSAGE_PROBLEMS);
    const more = problems.length - shown.length;
    super(
      `upstream data no longer matches the site's schemas (${problems.length} problem${
        problems.length === 1 ? "" : "s"
      }):\n  - ${shown.join("\n  - ")}${more > 0 ? `\n  … and ${more} more` : ""}`,
    );
  }
}

/** How many problems a {@link SnapshotDriftError} message lists; `problems` holds all. */
const MESSAGE_PROBLEMS = 50;

/** Collect problems, each once, and throw them together as a {@link SnapshotDriftError}. */
export function collectProblems(): { fail: Fail; throwIfProblems: () => void } {
  const problems = new Set<string>();
  return {
    fail: (line) => void problems.add(line),
    throwIfProblems: () => {
      if (problems.size > 0) throw new SnapshotDriftError([...problems].sort());
    },
  };
}

export function describeIssues(error: z.ZodError): string {
  return error.issues
    .map(
      (issue) => `${issue.path.length > 0 ? issue.path.join(".") : "(record)"}: ${issue.message}`,
    )
    .join("; ");
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function propertiesTypeOf(item: unknown): string | undefined {
  const type = (item as { properties?: { propertiesType?: unknown } | null } | null)?.properties
    ?.propertiesType;
  return typeof type === "string" ? type : undefined;
}

/** The items that are money. */
export const CURRENCIES: Readonly<Record<string, "RUB" | "USD" | "EUR">> = {
  "5449016a4bdc2d6f028b456f": "RUB",
  "5696686a4bdc2da3298b456a": "USD",
  "569668774bdc2da2298b4568": "EUR",
};

/** Code-unit order, independent of the build machine's locale. */
export const compareStrings = (a: string, b: string): number => Number(a > b) - Number(a < b);

export const byId = (a: { id: string }, b: { id: string }) => compareStrings(a.id, b.id);

/** What upstream leaves in a text field whose translation did not apply. */
export const translationKey = (
  id: string,
  field: "Name" | "ShortName" | "Nickname" | "name",
): string => `${id} ${field}`;

export const untranslated = (at: string, field: string): string =>
  `${at}: ${field} is still its translation key; the _en document did not apply`;

export const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

/**
 * A weapon's `defaultAmmo`, resolved to what the Builder shows: its short name and speed.
 * `null` when upstream publishes the item with no `properties` at all (the RShG-2's rocket),
 * since there is then no speed to show. Anything else that is not a cartridge with a
 * positive `initialSpeed` is drift, returned as the problem to report.
 */
export function resolveDefaultAmmo(
  items: Readonly<Record<string, unknown>>,
  ammoId: string,
): SnapshotDefaultAmmo | null | string {
  const raw = items[ammoId] as
    | {
        shortName?: unknown;
        types?: unknown;
        properties?: { initialSpeed?: unknown } | null;
      }
    | undefined;
  if (raw === undefined) return `defaultAmmo ${ammoId} is not in the items document`;
  // Ammo either way: typed as ammo with no properties (the RShG-2's rocket), which has no
  // speed to show, or an ItemPropertiesAmmo record. Anything else is drift.
  if (raw.properties === null) {
    const isAmmo = Array.isArray(raw.types) && raw.types.includes("ammo");
    return isAmmo ? null : `defaultAmmo ${ammoId} has no properties and is not ammo`;
  }
  if (propertiesTypeOf(raw) !== "ItemPropertiesAmmo") {
    return `defaultAmmo ${ammoId} is ${String(propertiesTypeOf(raw))}, not ammo`;
  }
  const parsed = defaultAmmoSchema.safeParse({
    id: ammoId,
    shortName: raw.shortName,
    initialSpeed: raw.properties?.initialSpeed,
  });
  if (!parsed.success) return `defaultAmmo ${ammoId}: ${describeIssues(parsed.error)}`;
  if (parsed.data.shortName === translationKey(ammoId, "ShortName")) {
    return untranslated(`defaultAmmo ${ammoId}`, "shortName");
  }
  return parsed.data;
}

/** One line per count below its floor. */
export function floorProblems<K extends string>(
  counts: Readonly<Record<K, number>>,
  floors: Readonly<Record<K, number>>,
): string[] {
  return (Object.keys(floors) as K[])
    .filter((what) => counts[what] < floors[what])
    .map(
      (what) =>
        `floors: ${what} ${counts[what]}, below the floor of ${floors[what]}; rows went unrecognised`,
    );
}

/** Report each document that is not the container its readers expect. */
export function checkDocuments(docs: SnapshotDocuments, fail: Fail): void {
  if (!isRecord(docs.traders)) fail("traders: expected an id-keyed object");
  if (!isRecord(docs.tasks) || !isRecord(docs.tasks.tasks)) fail("tasks: expected `tasks` map");
  if (!Array.isArray(docs.barters)) fail("barters: expected an array");
  if (!isRecord(docs.items) || !isRecord(docs.items.items)) fail("items: expected `items` map");
}

/** Report an item whose name or short name is still its translation key. */
export function checkItemNames(
  item: { readonly id: string; readonly name: string; readonly shortName: string },
  fail: Fail,
): void {
  const at = `items/${item.id}`;
  if (item.name === translationKey(item.id, "Name")) fail(untranslated(at, "name"));
  if (item.shortName === translationKey(item.id, "ShortName")) fail(untranslated(at, "shortName"));
}

/** Every trader, in document order. */
export function readTraders(traders: TradersDocument, fail: Fail): TraderListItem[] {
  return Object.entries(traders).flatMap(([key, raw]) => {
    const parsed = traderListItemSchema.safeParse(raw);
    if (!parsed.success) {
      fail(`traders/${key}: ${describeIssues(parsed.error)}`);
      return [];
    }
    if (parsed.data.name === translationKey(key, "Nickname"))
      fail(untranslated(`traders/${key}`, "name"));
    return [parsed.data];
  });
}

/** Every task, by the key upstream files it under, with its trader's name joined on. */
export function readTasks(
  tasks: TasksDocument["tasks"],
  traderNameById: ReadonlyMap<string, string>,
  fail: Fail,
): Map<string, TaskListItem> {
  const byKey = new Map<string, TaskListItem>();
  for (const [key, raw] of Object.entries(tasks)) {
    const traderId = (raw as { trader?: unknown } | null)?.trader;
    const normalizedName = typeof traderId === "string" ? traderNameById.get(traderId) : undefined;
    if (normalizedName === undefined) {
      fail(`tasks/${key}: trader ${String(traderId)} is not in the traders document`);
      continue;
    }
    const parsed = taskListItemSchema.safeParse({ ...(raw as object), trader: { normalizedName } });
    if (!parsed.success) {
      fail(`tasks/${key}: ${describeIssues(parsed.error)}`);
      continue;
    }
    byKey.set(key, parsed.data);
    if (parsed.data.name === translationKey(key, "name"))
      fail(untranslated(`tasks/${key}`, "name"));
  }
  return byKey;
}

/**
 * The barters whose reward is in scope. `inScope` is asked about whatever upstream sent as the
 * reward's id, so it decides what to make of one that is not a string.
 */
export function readBarters(
  barters: BartersDocument,
  inScope: (offeredItemId: unknown) => boolean,
  fail: Fail,
): Barter[] {
  return barters.flatMap((raw, index) => {
    const offered = (raw as { offeredItem?: { item?: unknown } } | null)?.offeredItem?.item;
    if (!inScope(offered)) return [];
    const parsed = barterSchema.safeParse(raw);
    if (parsed.success) return [parsed.data];
    fail(`barters[${index}]: ${describeIssues(parsed.error)}`);
    return [];
  });
}
