import { slotAtPath, visibleSlots } from "../queries/slot-graph.js";
import { applyBuildAction, need, settle, type BuildContext, type BuildState } from "./reducer.js";
import { lostParts, planSwap, type AsidePart, type SwapPlan, type SwapPlanned } from "./swap.js";

/**
 * A build on the bench: the build, plus what only its editor keeps. A share link never carries
 * the locks or the tray ({@link BuildState} alone makes a `BuildV6`).
 */
export interface Workbench extends BuildState {
  /** Paths whose part Auto build leaves alone. A lock lasts as long as that part stays there. */
  readonly locked: readonly string[];
  /** Parts that came off and can go back on, newest first. */
  readonly aside: readonly AsidePart[];
}

export type WorkbenchAction =
  /** Fit a part, taking off whatever clashes with it. Throws for a swap {@link planSwap} refuses. */
  | { readonly type: "fit"; readonly path: string; readonly itemId: string }
  | { readonly type: "takeOff"; readonly path: string }
  /** Put a tray entry back on. Throws when {@link planRefit} refuses. */
  | { readonly type: "refit"; readonly index: number }
  | { readonly type: "clearAside" }
  | { readonly type: "toggleLock"; readonly path: string }
  /** Lock or unlock the parts at several paths, as one step. Paths with no part are ignored. */
  | { readonly type: "setLocks"; readonly paths: readonly string[]; readonly locked: boolean }
  /** Every part at once: an Auto build or a preset. The tray stays as it is. */
  | { readonly type: "replaceAll"; readonly attachments: Readonly<Record<string, string>> }
  | {
      readonly type: "changeWeapon";
      readonly weaponId: string;
      readonly seed: Readonly<Record<string, string>>;
    }
  | { readonly type: "dismissOrphaned" };

/** What putting a tray entry back does, or why it cannot go back. */
export type RefitPlan =
  | {
      readonly ok: true;
      /** The slot it goes to: its old one, or the first open one that takes it. */
      readonly path: string;
      readonly swap: SwapPlanned;
      /** What was sitting on it that does not go back with it, and so stays in the tray. */
      readonly left: readonly AsidePart[];
    }
  | { readonly ok: false; readonly reason: "no-slot" | "clashes-with-parent" };

/** A build put on the bench: nothing locked, nothing set aside. */
export function toWorkbench(build: BuildState): Workbench {
  return { ...build, locked: [], aside: [] };
}

/**
 * How a set-aside part goes back: to its old slot when the build still has one there that takes
 * it, else to the first open slot that does. What was sitting on it goes back with it, ahead of
 * the parts of whatever it replaces. A slot where that would change nothing does not count: the
 * same part is there already, with nothing left to add.
 */
export function planRefit(
  build: Pick<BuildState, "attachments">,
  part: AsidePart,
  ctx: BuildContext,
): RefitPlan {
  const { attachments } = build;
  const { itemId, under } = part;
  if (!ctx.parts.has(itemId)) return { ok: false, reason: "no-slot" };
  const old = slotAtPath(ctx.tree, attachments, part.path);
  const paths = [
    ...(old?.allowedItemIds.has(itemId) === true ? [old.path] : []),
    ...visibleSlots(ctx.tree, attachments)
      .filter((s) => attachments[s.path] === undefined && s.allowedItemIds.has(itemId))
      .map((s) => s.path),
  ];
  let clashes = false;
  for (const path of paths) {
    const swap = planSwap(attachments, { path, itemId, under }, ctx);
    if (!swap.ok) {
      clashes = true;
      continue;
    }
    if (sameParts(swap.attachments, attachments)) continue;
    const whole = {
      [path]: itemId,
      ...Object.fromEntries(Object.entries(under).map(([rel, id]) => [`${path}/${rel}`, id])),
    };
    return { ok: true, path, swap, left: lostParts(whole, swap.attachments) };
  }
  return { ok: false, reason: clashes ? "clashes-with-parent" : "no-slot" };
}

/**
 * The one way a build on the bench changes. Parts follow {@link planSwap}; whatever comes off
 * goes to the front of the tray, except in a straight swap, where only the replaced part comes
 * off and undo covers it. An action that changes nothing returns the state it was given, so it
 * adds no step to undo. Like `applyBuildAction`, it throws on a change it refuses.
 */
export function applyWorkbenchAction(
  state: Workbench,
  action: WorkbenchAction,
  ctx: BuildContext | null,
): Workbench {
  switch (action.type) {
    case "changeWeapon":
      return toWorkbench(applyBuildAction(state, action, ctx));
    case "dismissOrphaned":
      return state.orphaned.length === 0
        ? state
        : { ...state, ...applyBuildAction(state, action, ctx) };
    case "clearAside":
      return state.aside.length === 0 ? state : { ...state, aside: [] };
    case "toggleLock":
      return toggleLock(state, action.path);
    case "setLocks":
      return setLocks(state, action.paths, action.locked);
    case "replaceAll":
      return change(state, action.attachments, state.aside, need(ctx, state.weaponId));
    case "takeOff": {
      const c = need(ctx, state.weaponId);
      const swap = taken(planSwap(state.attachments, { path: action.path, itemId: null }, c));
      return change(state, swap.attachments, [...swap.cameOff, ...state.aside], c);
    }
    case "fit": {
      const c = need(ctx, state.weaponId);
      const swap = taken(planSwap(state.attachments, action, c));
      return change(state, swap.attachments, [...toTray(swap, action.path), ...state.aside], c);
    }
    case "refit": {
      const c = need(ctx, state.weaponId);
      const part = state.aside[action.index];
      if (part === undefined) throw new Error(`Nothing set aside at ${action.index}`);
      const plan = planRefit(state, part, c);
      if (!plan.ok) throw new Error(`${part.itemId} cannot go back on: ${plan.reason}`);
      const rest = state.aside.filter((_, i) => i !== action.index);
      const aside = [...toTray(plan.swap, plan.path), ...plan.left, ...rest];
      return change(state, plan.swap.attachments, aside, c);
    }
  }
}

function taken(plan: SwapPlan): SwapPlanned {
  if (!plan.ok) {
    throw new Error(`That part clashes with ${plan.clashes[0]!.withItemId}, which it sits on`);
  }
  return plan;
}

/** What a swap at `path` sets aside: nothing when the replaced part alone comes off. */
export function toTray(swap: SwapPlanned, path: string): readonly AsidePart[] {
  const [first, ...others] = swap.cameOff;
  const straight =
    first?.path === path && others.length === 0 && Object.keys(first.under).length === 0;
  return straight ? [] : swap.cameOff;
}

/** How many set-aside parts the tray holds. One more pushes out the one that came off first. */
export const TRAY_SIZE = 40;

function change(
  state: Workbench,
  attachments: Readonly<Record<string, string>>,
  aside: readonly AsidePart[],
  ctx: BuildContext,
): Workbench {
  if (sameParts(attachments, state.attachments) && aside.length === state.aside.length) {
    return state;
  }
  const next = settle(state, attachments, ctx);
  const stays = (path: string) =>
    next.attachments[path] !== undefined && next.attachments[path] === state.attachments[path];
  return { ...next, locked: state.locked.filter(stays), aside: aside.slice(0, TRAY_SIZE) };
}

function sameParts(
  a: Readonly<Record<string, string>>,
  b: Readonly<Record<string, string>>,
): boolean {
  const paths = Object.keys(a);
  return paths.length === Object.keys(b).length && paths.every((path) => a[path] === b[path]);
}

function toggleLock(state: Workbench, path: string): Workbench {
  if (state.locked.includes(path)) {
    return { ...state, locked: state.locked.filter((p) => p !== path) };
  }
  if (state.attachments[path] === undefined) throw new Error(`Nothing to lock at ${path}`);
  return { ...state, locked: [...state.locked, path] };
}

function setLocks(state: Workbench, paths: readonly string[], lock: boolean): Workbench {
  const change = paths.filter(
    (p) => state.attachments[p] !== undefined && state.locked.includes(p) !== lock,
  );
  if (change.length === 0) return state;
  const locked = lock
    ? [...state.locked, ...new Set(change)]
    : state.locked.filter((p) => !change.includes(p));
  return { ...state, locked };
}
