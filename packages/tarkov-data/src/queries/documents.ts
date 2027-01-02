/**
 * Shapes of the upstream json.tarkov.dev documents after translation merge.
 *
 * Both are keyed by id rather than being arrays, which is the main structural difference
 * from the GraphQL API these selectors replaced.
 */

/** One entry in the upstream armor-material lookup, keyed by material id. */
export interface ArmorMaterialEntry {
  id: string;
  name: string;
  destructibility: number;
}

/** The upstream items document. One map holding every item type, plus lookup tables. */
export interface ItemsDocument {
  items: Record<string, unknown>;
  /**
   * Material id -> material. Armor items carry `properties.material` as a bare id
   * where the GraphQL API embedded the resolved object, so armor selection joins here.
   */
  armorMaterials?: Record<string, ArmorMaterialEntry>;
  /**
   * Category id -> category. Slot filters reference categories by id where the GraphQL API
   * embedded `{ id, name, normalizedName }`.
   */
  itemCategories?: Record<string, unknown>;
  /** The flea market's own rules: when it opens, and its fee. */
  fleaMarket?: unknown;
}

/** The upstream tasks document. */
export interface TasksDocument {
  tasks: Record<string, unknown>;
  /** Prestige levels, which a quest names by id. */
  prestige?: unknown;
}

/**
 * The upstream barters document. Unlike items/tasks, `data` is an array, not an id-keyed map.
 * Records are validated against `barterSchema` by the snapshot generator.
 */
export type BartersDocument = unknown[];

/** The upstream crafts document: an array, like barters. */
export type CraftsDocument = unknown[];

/** The upstream hideout document: stations by id, with no wrapper key. */
export type HideoutDocument = Record<string, unknown>;
