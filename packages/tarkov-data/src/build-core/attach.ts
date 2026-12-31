import { conflictsWith } from "../conflicts.js";
import { expandSlots, slotAtPath } from "../queries/slot-graph.js";
import type { BuildContext } from "./reducer.js";

type Attachments = Readonly<Record<string, string>>;

/**
 * Fit `itemId` at `path` (or empty it), carrying over what still fits.
 *
 * The old part's subtree comes off with it. The parts in `under` (path below the new part →
 * item id: what a set-aside part had on it) go on first, then the old part's own. Parents
 * first, each goes where the new part has a slot of the same name that takes it, and only if
 * that clashes with nothing already on the weapon. A part that does not go back is dropped: a
 * same-named slot on another part is another slot, with its own allowed items and conflicts,
 * and keeping a part in it unchecked once hid a clash (#240: a gas block carried under an A2
 * barrel that a fitted AX-15 4" handguard blocks).
 *
 * The new part itself is not checked against the build: {@link planSwap} clears its clashes.
 */
export function attach(
  attachments: Attachments,
  path: string,
  itemId: string | null,
  ctx: BuildContext,
  under: Attachments = {},
): Record<string, string> {
  const slot = slotAtPath(ctx.tree, attachments, path);
  if (slot === null) throw new Error(`No slot at ${path} in this build`);
  if (itemId !== null && !slot.allowedItemIds.has(itemId)) {
    throw new Error(`${slot.label} does not take ${itemId}`);
  }
  const next = withAttachment(attachments, path, itemId);
  if (itemId === null) return next;

  const carry = (
    from: Attachments,
    ownerId: string,
    ownerPath: string,
    ancestors: ReadonlySet<string>,
  ): void => {
    for (const child of expandSlots(ctx.tree.graph, ownerId, ownerPath)) {
      const id = from[child.path];
      if (id === undefined || !child.allowedItemIds.has(id) || ancestors.has(id)) continue;
      if (next[child.path] === undefined) {
        const build = { tree: ctx.tree, attachments: next, parts: ctx.parts };
        if (conflictsWith(build, { itemId: id, path: child.path }).length > 0) continue;
        next[child.path] = id;
      } else if (next[child.path] !== id) continue;
      carry(from, id, child.path, new Set([...ancestors, id]));
    }
  };
  const own = Object.fromEntries(Object.entries(under).map(([rel, id]) => [`${path}/${rel}`, id]));
  for (const from of [own, attachments]) {
    carry(from, itemId, path, new Set([ctx.tree.weaponId, itemId]));
  }
  return next;
}

/**
 * Set or clear the item at `path`. When the item there changes, every key beneath it goes too:
 * those slots belonged to the old item. Re-selecting the item already there changes nothing.
 */
function withAttachment(
  attachments: Attachments,
  path: string,
  itemId: string | null,
): Record<string, string> {
  if ((attachments[path] ?? null) === itemId) return { ...attachments };
  const next = withoutPart(attachments, path);
  if (itemId !== null) next[path] = itemId;
  return next;
}

/** `attachments` without the part at `path` and everything on it. */
export function withoutPart(attachments: Attachments, path: string): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [key, value] of Object.entries(attachments)) {
    if (key !== path && !isBelow(key, path)) next[key] = value;
  }
  return next;
}

/** Whether the slot at `path` is on the part at `above`, however deep. */
export function isBelow(path: string, above: string): boolean {
  return path.startsWith(`${above}/`);
}
