import type { SnapshotSource } from "../snapshot/types.js";

/**
 * Version of `hideout.json`. Bump it with any change to {@link HideoutData} or to how it is packed:
 * a tab opened before a deploy is then asked to reload instead of misreading the new file.
 */
export const HIDEOUT_DATA_SCHEMA = 1;

/** One item an upgrade uses up. */
export interface HideoutNeed {
  /** Upstream's id for the requirement, which TarkovTracker uses too. */
  readonly id: string;
  readonly item: string;
  readonly count: number;
  /** Bought ones don't count. Crafted ones do. */
  readonly foundInRaid: boolean;
}

/** One level of a station: what it takes to build and what it gives. */
export interface HideoutLevel {
  /** Upstream's id, which TarkovTracker uses too. */
  readonly id: string;
  readonly seconds: number;
  /** Everything but money. */
  readonly items: readonly HideoutNeed[];
  /** Money, as the item id of the currency. */
  readonly cash: readonly { readonly item: string; readonly count: number }[];
  /** Other stations it needs. The station's own level before this one is always needed too. */
  readonly stations: readonly { readonly station: string; readonly level: number }[];
  readonly traders: readonly { readonly trader: string; readonly level: number }[];
  readonly skills: readonly { readonly name: string; readonly level: number }[];
  /** What it gives, in words: "Scav cooldown −15%". Crafts are not in it. */
  readonly gives: readonly string[];
}

/** A station. Stations and traders are named by slug, upstream's `normalizedName`. */
export interface HideoutStation {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly picture: string;
  /** Level 1 first. */
  readonly levels: readonly HideoutLevel[];
}

export interface HideoutCraft {
  readonly id: string;
  readonly station: string;
  readonly level: number;
  readonly seconds: number;
  readonly makes: { readonly item: string; readonly count: number };
  /** `tool`: it is handed back when the craft is done. */
  readonly parts: readonly {
    readonly item: string;
    readonly count: number;
    readonly tool: boolean;
  }[];
  /** Whether it also takes an item only a quest gives. */
  readonly questItem: boolean;
  /** Slug of the quest that opens it. */
  readonly quest: string | null;
}

export interface HideoutItem {
  readonly name: string;
  readonly shortName: string;
  /** Empty when upstream links none. */
  readonly wiki: string;
  /** What the flea market's fee is worked out from. */
  readonly basePrice: number;
  /** The player level the flea market sells it at, or `null` when it is never on there. */
  readonly fleaLevel: number | null;
  /** The trader who pays most for it. */
  readonly sell: { readonly trader: string; readonly priceRUB: number } | null;
  /** Traders who sell it for money. `priceKey` finds the price in a `PriceTable`'s `trader`. */
  readonly offers: readonly {
    readonly trader: string;
    readonly level: number;
    readonly quest: string | null;
    readonly priceKey: string;
  }[];
}

/** The hideout, generated at build time and served packed as `/data/hideout.json`. */
export interface HideoutData {
  readonly schema: number;
  readonly source: SnapshotSource;
  /** The newest `updated` in the items document: in effect, when the documents were read. */
  readonly dataAsOf: string;
  /** In the order the page lists them. */
  readonly stations: readonly HideoutStation[];
  /** Without crafts only some editions of the game have, and the Bitcoin Farm's. */
  readonly crafts: readonly HideoutCraft[];
  /** Every item named here, money included, by id. */
  readonly items: Readonly<Record<string, HideoutItem>>;
  /** Names by slug. */
  readonly traders: Readonly<Record<string, string>>;
  readonly quests: Readonly<Record<string, string>>;
}
