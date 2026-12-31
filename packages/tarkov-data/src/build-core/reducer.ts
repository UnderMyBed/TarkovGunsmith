import type { BuildV6, PlayerProfile } from "../build-schema.js";
import { CURRENT_BUILD_VERSION } from "../build-schema.js";
import type { ConflictFields } from "../conflicts.js";
import type { WeaponTree } from "../queries/slot-graph.js";
import { resolveBuild } from "./resolve.js";

/** The part of a build its editor changes: the weapon, what is on it, and what is not. */
export interface BuildState {
  readonly weaponId: string;
  /** Slot path → item id. Every entry is on the weapon once the build has been loaded. */
  readonly attachments: Record<string, string>;
  /** Item ids from the saved build that are not on the weapon, oldest first. Never capped here. */
  readonly orphaned: string[];
}

/** The weapon's slot tree and the parts it can hold: what a change to its slots is checked against. */
export interface BuildContext {
  readonly tree: WeaponTree;
  readonly parts: ReadonlyMap<string, ConflictFields>;
}

/** The weapon's context, or a throw when there is none to check a change against. */
export function need(ctx: BuildContext | null, weaponId: string): BuildContext {
  if (ctx === null || ctx.tree.weaponId !== weaponId) {
    throw new Error(`No slot tree for weapon ${weaponId} to apply this build change against`);
  }
  return ctx;
}

/**
 * `state` with `attachments` resolved: what is on the weapon stays, and every other id is added to
 * `orphaned` once, never dropped. For a saved build that is where a part beneath an empty parent,
 * or one the game data no longer holds, ends up.
 */
export function settle(
  state: BuildState,
  attachments: Readonly<Record<string, string>>,
  ctx: BuildContext,
): BuildState {
  const resolved = resolveBuild(ctx.tree, attachments, ctx.parts);
  const orphaned = [...state.orphaned];
  for (const { itemId } of resolved.orphaned) {
    if (!orphaned.includes(itemId)) orphaned.push(itemId);
  }
  return { weaponId: state.weaponId, attachments: { ...resolved.attachments }, orphaned };
}

/** What a saved or shared build records besides its parts. */
export interface BuildMeta {
  readonly name?: string;
  readonly description?: string;
  /** Embedded when the author chose to share their progression. */
  readonly profile?: PlayerProfile;
  /** Defaults to now. */
  readonly createdAt?: string;
}

/**
 * The one way a build becomes a saved `BuildV6`: a share, a side of a comparison and Auto build's
 * own builds all go through here. A blank name or description is left out; both are
 * trimmed.
 */
export function toBuildPayload(state: BuildState, meta: BuildMeta = {}): BuildV6 {
  const name = meta.name?.trim() ?? "";
  const description = meta.description?.trim() ?? "";
  return {
    version: CURRENT_BUILD_VERSION,
    weaponId: state.weaponId,
    attachments: { ...state.attachments },
    orphaned: [...state.orphaned],
    createdAt: meta.createdAt ?? new Date().toISOString(),
    ...(name.length > 0 ? { name } : {}),
    ...(description.length > 0 ? { description } : {}),
    ...(meta.profile !== undefined ? { profileSnapshot: meta.profile } : {}),
  };
}
