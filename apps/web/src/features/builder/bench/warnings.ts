import {
  slotAtPath,
  visibleSlots,
  type AttachablePart,
  type ItemAvailability,
  type PriceGate,
  type PricedPreset,
  type ResolvedBuild,
  type SlotNode,
  type WeaponListItem,
  type WeaponTree,
} from "@tarkov/data";
import type { QuestName } from "../quest-names.js";
import type { BenchPrice } from "./bench-price.js";
import { listNames, slotKind, slotNoun } from "./areas.js";
import { cannot, cannotBuy, type Buyer } from "./where-to-buy.js";

/** Something wrong with the build, and what to press about it. */
export interface BenchWarning {
  readonly text: string;
  readonly action:
    | {
        readonly label: string;
        readonly type: "select";
        readonly path: string;
        readonly buyable: boolean;
      }
    | { readonly label: string; readonly type: "dismissOrphaned" }
    | null;
}

/** Whether the gun has a barrel slot and nothing in any of them. */
export function missingBarrel(
  tree: WeaponTree,
  attachments: Readonly<Record<string, string>>,
): SlotNode | null {
  const barrels = visibleSlots(tree, attachments).filter((s) =>
    slotKind(s.path).startsWith("mod_barrel"),
  );
  return barrels.some((s) => attachments[s.path] !== undefined) ? null : (barrels[0] ?? null);
}

/**
 * Whether the build has no barrel, so no accuracy to show. With the part that holds the barrel off
 * too there is no slot to be empty, so the gun's default preset says whether it takes one.
 */
export function lacksBarrel(
  tree: WeaponTree,
  attachments: Readonly<Record<string, string>>,
  presets: readonly Pick<PricedPreset, "isDefault" | "attachments">[],
): boolean {
  if (missingBarrel(tree, attachments) !== null) return true;
  const isBarrel = (path: string) => slotKind(path).startsWith("mod_barrel");
  const stock = presets.find((p) => p.isDefault);
  return (
    Object.keys(stock?.attachments ?? {}).some(isBarrel) && !Object.keys(attachments).some(isBarrel)
  );
}

export function benchWarnings({
  weapon,
  tree,
  resolved,
  orphaned,
  bench,
  gate,
  availabilityOf,
  nameOf,
  partName,
  questName,
  who = "you",
}: {
  weapon: WeaponListItem;
  tree: WeaponTree;
  resolved: ResolvedBuild<AttachablePart>;
  /** Parts of a loaded build that have no place on this gun. */
  orphaned: readonly string[];
  /** `null` until prices are in: only then is it known what can be bought. */
  bench: BenchPrice | null;
  /** The reader's own profile, which the texts then quote; `null` for anyone else's, or none. */
  gate: PriceGate;
  availabilityOf: (itemId: string) => ItemAvailability;
  nameOf: (itemId: string) => string;
  /** The same, but `undefined` for an id the game data does not hold. */
  partName: (itemId: string) => string | undefined;
  questName: QuestName;
  /** Whose profile {@link bench} was priced under. */
  who?: Buyer;
}): BenchWarning[] {
  const { attachments, missingRequired, conflicts, placed } = resolved;
  const out: BenchWarning[] = [];
  const cantBuy = (what: string) => `${cannot(who)} buy ${what}${who === "you" ? " yet" : ""}.`;

  const barrel = missingBarrel(tree, attachments);
  const missing = [
    ...missingRequired,
    ...(barrel === null || missingRequired.some((s) => s.path === barrel.path) ? [] : [barrel]),
  ];
  if (missing.length > 0) {
    const names = [...new Set(missing.map(slotNoun))];
    const what =
      names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;
    out.push({
      text: `This gun has no ${what}. It won't work until you add ${names.length === 1 ? "one" : "them"}.`,
      action: { label: "Pick one", type: "select", path: missing[0]!.path, buyable: false },
    });
  }

  const clash = conflicts[0];
  if (clash !== undefined) {
    const more = conflicts.length - 1;
    const a = nameOf(clash.a.itemId);
    out.push({
      text: `${a} and ${nameOf(clash.b.itemId)} can't be fitted together${more === 0 ? "" : `, and ${more} other ${more === 1 ? "pair clashes" : "pairs clash"}`}.`,
      action: { label: `Swap the ${a}`, type: "select", path: clash.a.path, buyable: false },
    });
  }

  if (bench?.price.status === "unobtainable") {
    const a = availabilityOf(weapon.id);
    out.push({
      text: a.available
        ? cantBuy(`the ${weapon.shortName}`)
        : cannotBuy(`The ${weapon.shortName}`, a, gate, questName),
      action: null,
    });
  }
  const locked = placed.filter((p) => bench?.leftOut.includes(p.itemId));
  const first = locked[0];
  if (first !== undefined) {
    const a = availabilityOf(first.itemId);
    const others = [...new Set(locked.map((p) => p.itemId))].slice(1);
    const name = nameOf(first.itemId);
    out.push({
      text:
        others.length === 0 && !a.available
          ? cannotBuy(name, a, gate, questName)
          : cantBuy(
              listNames([
                name,
                ...(others.length === 1 ? [nameOf(others[0]!)] : [`${others.length} other parts`]),
              ]),
            ),
      action: {
        label: "See what you can fit instead",
        type: "select",
        path: first.path,
        buyable: true,
      },
    });
  }

  if (orphaned.length > 0) {
    out.push({
      text: orphanedText(orphaned.map(partName)),
      action: { label: "Dismiss", type: "dismissOrphaned" },
    });
  }
  return out;
}

/** Parts gone from the game have no name to give, so they are counted. */
function orphanedText(names: readonly (string | undefined)[]): string {
  const known = names.filter((n) => n !== undefined);
  const gone = names.length - known.length;
  const shown = known.length > 3 ? [...known.slice(0, 2), `${known.length - 2} others`] : known;
  const text = [];
  if (known.length > 0) {
    text.push(
      `${known.length === 1 ? "A part of this build doesn't" : `${known.length} parts of this build don't`} fit the gun: ${listNames(shown)}.`,
    );
  }
  if (gone > 0) {
    text.push(
      `${gone === 1 ? "A part of this build is" : `${gone} parts of this build are`} no longer in the game.`,
    );
  }
  return text.join(" ");
}

/** The slot at `path`, or the closest one above it that the build still has, or the first. */
export function nearestSlot(
  tree: WeaponTree,
  attachments: Readonly<Record<string, string>>,
  path: string | null,
): SlotNode | null {
  for (let p = path; p !== null; p = p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : null) {
    const slot = slotAtPath(tree, attachments, p);
    if (slot !== null) return slot;
  }
  return visibleSlots(tree, attachments)[0] ?? null;
}
