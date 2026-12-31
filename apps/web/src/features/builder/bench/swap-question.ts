import { planRefit, planSwap, toTray, type AsidePart } from "@tarkov/data";
import type { BuildFigures, SwapQuestion } from "./swap-dialog.js";
import { lostWith, partsOf, type BenchParts } from "./swap-options.js";

/** A change to the build that may take parts off: a part from the list, or one from the tray. */
export type PendingSwap =
  | { readonly type: "fit"; readonly path: string; readonly itemId: string }
  | { readonly type: "refit"; readonly index: number };

/**
 * What to ask before `pending`, or `null` when nothing but the part it replaces comes off and it
 * can just be done. Also `null` for a swap the build refuses.
 */
export function swapQuestion(
  pending: PendingSwap,
  build: {
    readonly attachments: Readonly<Record<string, string>>;
    readonly aside: readonly AsidePart[];
    readonly locked: readonly string[];
  },
  bench: BenchParts,
  figuresOf: (attachments: Readonly<Record<string, string>>) => BuildFigures,
): SwapQuestion | null {
  const { attachments, aside, locked } = build;
  let path: string;
  let itemId: string;
  let swap;
  if (pending.type === "fit") {
    ({ path, itemId } = pending);
    swap = planSwap(attachments, { path, itemId }, bench);
    if (!swap.ok) return null;
  } else {
    const part = aside[pending.index];
    const plan = part === undefined ? null : planRefit({ attachments }, part, bench);
    if (part === undefined || plan === null || !plan.ok) return null;
    ({ path, swap } = plan);
    itemId = part.itemId;
  }
  const lost = lostWith(swap, path);
  if (lost.length === 0) return null;
  return {
    itemId,
    path,
    swap,
    lost,
    aside: toTray(swap, path).flatMap(partsOf).length,
    moved: swap.moved.map((p) => attachments[p]!),
    locked: lost.filter((p) => locked.includes(p.path)).map((p) => p.itemId),
    before: figuresOf(attachments),
    after: figuresOf(swap.attachments),
  };
}
