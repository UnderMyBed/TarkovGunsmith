import { conflictsWith, type Conflict } from "../conflicts.js";
import { attach, isBelow, withoutPart } from "./attach.js";
import type { BuildContext } from "./reducer.js";

/** A part that came off a build, with everything that was sitting on it. */
export interface AsidePart {
  /** The slot path it sat at. */
  readonly path: string;
  readonly itemId: string;
  /** What was on it: slot path below it → item id. */
  readonly under: Readonly<Record<string, string>>;
}

export interface SwapPlanned {
  readonly ok: true;
  /** The build after the swap. */
  readonly attachments: Readonly<Record<string, string>>;
  /**
   * Everything the swap takes off, the replaced part included, grouped under the topmost part
   * that comes off. The replaced part is first: put back in this order, every part finds its
   * place again. Put back after a part it clashed with, it would miss what had moved across.
   */
  readonly cameOff: readonly AsidePart[];
  /** Paths below the slot whose part stays: it moves across to the new part. */
  readonly moved: readonly string[];
  /** The clashes that take parts off: each names a part the new one cannot be fitted with. */
  readonly clashes: readonly Conflict[];
}

/** What a swap would do, or why it cannot be done. */
export type SwapPlan =
  | SwapPlanned
  | {
      readonly ok: false;
      /** The new part clashes with a part its own slot sits on, which cannot come off. */
      readonly reason: "clashes-with-parent";
      readonly clashes: readonly Conflict[];
    };

export interface Swap {
  readonly path: string;
  /** The part to fit, or `null` to take off what is there. */
  readonly itemId: string | null;
  /** Parts to fit on it, ahead of what it replaces: path below it → item id. */
  readonly under?: Readonly<Record<string, string>>;
}

/**
 * What fitting a part does to the whole build, before it is done.
 *
 * Every fitted part the new one clashes with comes off, with whatever sits on it. Then the new
 * part goes in, and what was on the old one moves across where it can ({@link attach}). The
 * build that results has no clash with the new part. Like `attach`, it throws for a slot the
 * build does not have or that does not take the part.
 */
export function planSwap(
  attachments: Readonly<Record<string, string>>,
  { path, itemId, under }: Swap,
  ctx: BuildContext,
): SwapPlan {
  const clashes =
    itemId === null || attachments[path] === itemId
      ? []
      : conflictsWith({ tree: ctx.tree, attachments, parts: ctx.parts }, { itemId, path });
  const parents = clashes.filter((c) => isBelow(path, c.atPath));
  if (parents.length > 0) return { ok: false, reason: "clashes-with-parent", clashes: parents };

  const cleared = clashes.reduce((build, c) => withoutPart(build, c.atPath), { ...attachments });
  const next = attach(cleared, path, itemId, ctx, under);
  const replaced = attachments[path] !== next[path];
  const lost = lostParts(attachments, next);
  return {
    ok: true,
    attachments: next,
    cameOff: [...lost.filter((g) => g.path === path), ...lost.filter((g) => g.path !== path)],
    moved: replaced
      ? Object.keys(attachments).filter((p) => isBelow(p, path) && next[p] === attachments[p])
      : [],
    clashes,
  };
}

/** The parts of `before` that `after` does not hold at the same path, grouped by topmost part. */
export function lostParts(
  before: Readonly<Record<string, string>>,
  after: Readonly<Record<string, string>>,
): AsidePart[] {
  const lost = Object.keys(before).filter((path) => after[path] !== before[path]);
  const isLost = new Set(lost);
  // The topmost lost part above a path, through lost parts only: a part that stayed breaks the
  // chain, and what came off it is a group of its own.
  const topOf = (path: string): string => {
    const parent = path.slice(0, Math.max(0, path.lastIndexOf("/")));
    return isLost.has(parent) ? topOf(parent) : path;
  };
  const groups = new Map<string, Record<string, string>>();
  for (const path of lost) {
    const top = topOf(path);
    const under = groups.get(top) ?? {};
    groups.set(top, under);
    if (path !== top) under[path.slice(top.length + 1)] = before[path]!;
  }
  return [...groups].map(([path, under]) => ({ path, itemId: before[path]!, under }));
}
