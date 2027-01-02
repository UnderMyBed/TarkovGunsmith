import { findRow, type Chosen } from "./choice.js";
import { awayFor } from "./craft-groups.js";
import { upgradeGroups } from "./groups.js";
import type { HideoutView } from "./needs.js";
import { scopeOf } from "./upgrades.js";

/** What a link to the page asks for: an upgrade by its key, or a craft by its id. */
export interface HideoutLink {
  readonly upgrade?: string;
  readonly craft?: string;
}

export type HideoutPart = "upgrades" | "crafts" | "levels";

/** What the player set on the page. */
export interface HideoutChoices {
  /** `null` until they pick one: their levels to begin with, and upgrades once those are set. */
  readonly part: HideoutPart | null;
  /** For `scopeOf`. */
  readonly scope: string;
  /** How long they will be away, in seconds. */
  readonly away: number;
  /** The station whose crafts show, or `null` for all. */
  readonly station: string | null;
}

export const FIRST_CHOICES: HideoutChoices = {
  part: null,
  scope: "next",
  away: 28_800,
  station: null,
};

/** What the page starts with for a link. What the link names and isn't there is ignored. */
export function openLink(
  view: HideoutView,
  link: HideoutLink,
  now: HideoutChoices,
): { readonly choices: HideoutChoices; readonly chosen: Chosen | null } {
  const upgrade = view.book.upgrades.get(link.upgrade ?? "");
  if (upgrade !== undefined) {
    const chosen = { kind: "upgrade", key: upgrade.key } as const;
    const has = (scope: string) =>
      findRow(upgradeGroups(view, scopeOf(view, scope)), chosen) !== null;
    const scope = [now.scope, "next", "all"].find(has) ?? now.scope;
    return { choices: { ...now, part: "upgrades", scope }, chosen };
  }
  const craft = view.book.data.crafts.find(({ id }) => id === link.craft);
  if (craft === undefined) return { choices: now, chosen: null };
  return {
    choices: { ...now, part: "crafts", away: awayFor(craft, now.away), station: null },
    // Which group it is in isn't known before prices are.
    chosen: { kind: "craft", key: craft.id, group: "" },
  };
}
