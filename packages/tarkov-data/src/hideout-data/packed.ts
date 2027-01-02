import { fullWiki, lean, shortWiki } from "../snapshot/lean.js";
import type {
  HideoutCraft,
  HideoutData,
  HideoutItem,
  HideoutLevel,
  HideoutStation,
} from "./types.js";

/** The same record with its item named by position in {@link PackedHideoutData.items}. */
type ByPosition<T extends { readonly item: string }> = Omit<T, "item"> & { readonly item: number };
type PackedNeed = ByPosition<HideoutLevel["items"][number]>;
type PackedPart = ByPosition<HideoutCraft["parts"][number]>;
type PackedLevel = Omit<HideoutLevel, "items" | "cash"> & {
  readonly items: readonly Partial<PackedNeed>[];
  readonly cash: readonly ByPosition<HideoutLevel["cash"][number]>[];
};
type PackedCraft = Omit<HideoutCraft, "makes" | "parts"> & {
  readonly makes: ByPosition<HideoutCraft["makes"]>;
  readonly parts: readonly Partial<PackedPart>[];
};
type PackedOffer = Partial<HideoutItem["offers"][number]>;
type PackedItem = Omit<HideoutItem, "offers"> & {
  readonly id: string;
  /** Each `priceKey` without the item's id, which it starts with. */
  readonly offers: readonly PackedOffer[];
};

/**
 * {@link HideoutData} as `/data/hideout.json` holds it: the same data, written to download small.
 * Items are named by position, and a field at its usual value is left out. Only
 * {@link packHideoutData} and {@link unpackHideoutData} read this shape.
 */
export type PackedHideoutData = Omit<HideoutData, "items" | "stations" | "crafts"> & {
  readonly items: readonly Partial<PackedItem>[];
  readonly stations: readonly (Omit<HideoutStation, "levels"> & {
    readonly levels: readonly Partial<PackedLevel>[];
  })[];
  readonly crafts: readonly Partial<PackedCraft>[];
};

const USUAL_NEED = { count: 1, foundInRaid: false } as const;
const USUAL_LEVEL = {
  seconds: 0,
  items: [],
  cash: [],
  stations: [],
  traders: [],
  skills: [],
  gives: [],
} as const;
const USUAL_PART = { count: 1, tool: false } as const;
const USUAL_CRAFT = { questItem: false, quest: null } as const;
const USUAL_OFFER = { quest: null } as const;
const USUAL_ITEM = { wiki: "", fleaLevel: 15, sell: null, offers: [] } as const;

/** The hideout data as it is served. Loses nothing: {@link unpackHideoutData} gives it back. */
export function packHideoutData(data: HideoutData): PackedHideoutData {
  const positions = new Map(Object.keys(data.items).map((id, position) => [id, position]));
  const placed = <T extends { readonly item: string }>(named: T): ByPosition<T> => {
    const item = positions.get(named.item);
    if (item === undefined) {
      throw new Error(`the hideout names item ${named.item}, which has no name`);
    }
    return { ...named, item };
  };
  return {
    ...data,
    items: Object.entries(data.items).map(([id, item]) => {
      const offers = item.offers.map((offer) =>
        lean({ ...offer, priceKey: offer.priceKey.slice(id.length) }, USUAL_OFFER),
      );
      return lean<PackedItem>(
        { id, ...item, wiki: shortWiki(item.wiki), offers },
        { ...USUAL_ITEM, shortName: item.name },
      );
    }),
    stations: data.stations.map((station) => ({
      ...station,
      levels: station.levels.map((level) =>
        lean<PackedLevel>(
          {
            ...level,
            items: level.items.map((need) => lean(placed(need), USUAL_NEED)),
            cash: level.cash.map(placed),
          },
          USUAL_LEVEL,
        ),
      ),
    })),
    crafts: data.crafts.map((craft) =>
      lean<PackedCraft>(
        {
          ...craft,
          makes: placed(craft.makes),
          parts: craft.parts.map((part) => lean(placed(part), USUAL_PART)),
        },
        USUAL_CRAFT,
      ),
    ),
  };
}

/** The hideout data every reader uses, from the served file. */
export function unpackHideoutData(packed: PackedHideoutData): HideoutData {
  const named = <T extends { readonly item: number }>(placed: T): T & { readonly item: string } => {
    const id = packed.items[placed.item]?.id;
    if (id === undefined) throw new Error(`hideout.json: no item at position ${placed.item}`);
    return { ...placed, item: id as never };
  };
  return {
    ...packed,
    items: Object.fromEntries(
      packed.items.map((lacking) => {
        const { id, ...item } = {
          ...USUAL_ITEM,
          shortName: lacking.name,
          ...lacking,
        } as PackedItem;
        const offers = item.offers.map(
          (offer) =>
            ({
              ...USUAL_OFFER,
              ...offer,
              priceKey: id + offer.priceKey!,
            }) as HideoutItem["offers"][number],
        );
        return [id, { ...item, wiki: fullWiki(item.wiki), offers }];
      }),
    ),
    stations: packed.stations.map((station) => ({
      ...station,
      levels: station.levels.map((lacking): HideoutLevel => {
        const level = { ...USUAL_LEVEL, ...lacking } as PackedLevel;
        return {
          ...level,
          items: level.items.map((need) => named({ ...USUAL_NEED, ...need } as PackedNeed)),
          cash: level.cash.map(named),
        };
      }),
    })),
    crafts: packed.crafts.map((lacking): HideoutCraft => {
      const craft = { ...USUAL_CRAFT, ...lacking } as PackedCraft;
      return {
        ...craft,
        makes: named(craft.makes),
        parts: craft.parts.map((part) => named({ ...USUAL_PART, ...part } as PackedPart)),
      };
    }),
  };
}
