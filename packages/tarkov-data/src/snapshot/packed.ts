import type { SlotDef, SlotOwner } from "../queries/slot-graph.js";
import type { UnpricedOffer } from "../queries/shared/buy-for.js";
import type { BuilderSnapshot, SnapshotPart, SnapshotWeapon } from "./types.js";

/**
 * An item of the snapshot by its position among the ids of every weapon and part, sorted.
 *
 * Slots and conflict lists name the same few thousand items tens of thousands of times. A
 * 24-character id costs far more to download than a position, and compression does not make
 * up the difference: the repeats are too far apart for the edge's compressor to find.
 */
type ItemPosition = number;

/** An item, or the id itself for one the snapshot does not hold. */
type ItemRef = ItemPosition | string;

type PackedSlotOwner = Omit<SlotOwner, "slots"> & {
  readonly slots: readonly (Omit<SlotDef, "allowedItemIds"> & {
    readonly allowedItemIds: readonly ItemRef[];
  })[];
};

/** `iconLink` is left out when it is {@link defaultIcon}. */
type PackedWeapon = Omit<SnapshotWeapon, "iconLink"> & { readonly iconLink?: string };
type PackedPart = Omit<SnapshotPart, "iconLink" | "conflictingItems"> & {
  readonly iconLink?: string;
  readonly conflictingItems: readonly ItemRef[];
};

/**
 * {@link BuilderSnapshot} as `/data/builder-snapshot.json` holds it: the same data, written
 * to download small. Only {@link packSnapshot} and {@link unpackSnapshot} read this shape.
 */
export type PackedSnapshot = Omit<BuilderSnapshot, "weapons" | "parts" | "slots" | "offers"> & {
  readonly weapons: readonly PackedWeapon[];
  readonly parts: readonly PackedPart[];
  /** One entry per item position; `null` for an item with no slots. */
  readonly slots: readonly (PackedSlotOwner | null)[];
  /** One entry per item position; `null` for an item with no offer list. */
  readonly offers: readonly (readonly UnpricedOffer[] | null)[];
};

const defaultIcon = (id: string): string => `https://assets.tarkov.dev/${id}-icon.webp`;

/** The id at each {@link ItemPosition}. */
function itemIds(snapshot: {
  readonly weapons: readonly { readonly id: string }[];
  readonly parts: readonly { readonly id: string }[];
}): string[] {
  return [...snapshot.weapons, ...snapshot.parts].map((item) => item.id).sort();
}

function packIcon<T extends { readonly id: string; readonly iconLink: string }>(
  item: T,
): Omit<T, "iconLink"> & { iconLink?: string } {
  const { iconLink, ...rest } = item;
  return iconLink === defaultIcon(item.id) ? rest : { ...rest, iconLink };
}

/** The snapshot as it is served. Loses nothing: {@link unpackSnapshot} gives it back. */
export function packSnapshot(snapshot: BuilderSnapshot): PackedSnapshot {
  const ids = itemIds(snapshot);
  const positions = new Map(ids.map((id, position) => [id, position]));
  const ref = (id: string): ItemRef => positions.get(id) ?? id;
  const byPosition = <T>(label: string, record: Readonly<Record<string, T>>): (T | null)[] => {
    for (const id of Object.keys(record)) {
      if (!positions.has(id)) throw new Error(`${label} names ${id}, not a weapon or part`);
    }
    return ids.map((id) => record[id] ?? null);
  };
  return {
    ...snapshot,
    weapons: snapshot.weapons.map(packIcon),
    parts: snapshot.parts.map((part) => ({
      ...packIcon(part),
      conflictingItems: part.conflictingItems.map(ref),
    })),
    slots: byPosition("slots", snapshot.slots).map(
      (owner) =>
        owner && {
          ...owner,
          slots: owner.slots.map((slot) => ({
            ...slot,
            allowedItemIds: slot.allowedItemIds.map(ref),
          })),
        },
    ),
    offers: byPosition("offers", snapshot.offers),
  };
}

/** The snapshot every reader uses, from the served file. */
export function unpackSnapshot(packed: PackedSnapshot): BuilderSnapshot {
  const ids = itemIds(packed);
  const idAt = (position: ItemPosition): string => {
    const id = ids[position];
    if (id === undefined) throw new Error(`builder-snapshot.json: no item at position ${position}`);
    return id;
  };
  const deref = (entry: ItemRef): string => (typeof entry === "number" ? idAt(entry) : entry);
  const byId = <T, U>(list: readonly (T | null)[], read: (value: T) => U): Record<string, U> => {
    const out: Record<string, U> = {};
    list.forEach((value, position) => {
      if (value !== null) out[idAt(position)] = read(value);
    });
    return out;
  };
  return {
    ...packed,
    weapons: packed.weapons.map((weapon) => ({
      ...weapon,
      iconLink: weapon.iconLink ?? defaultIcon(weapon.id),
    })),
    parts: packed.parts.map((part) => ({
      ...part,
      iconLink: part.iconLink ?? defaultIcon(part.id),
      conflictingItems: part.conflictingItems.map(deref),
    })),
    slots: byId(packed.slots, (owner) => ({
      ...owner,
      slots: owner.slots.map((slot) => ({
        ...slot,
        allowedItemIds: slot.allowedItemIds.map(deref),
      })),
    })),
    offers: byId(packed.offers, (list) => list),
  };
}
