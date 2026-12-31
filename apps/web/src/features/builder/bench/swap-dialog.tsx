import { useEffect, useId, useRef } from "react";
import type { SwapPlanned } from "@tarkov/data";
import type { WeaponSpec } from "@tarkov/ballistics";
import { Button, cn } from "@tarkov/ui";
import { formatRub } from "../build-price.js";
import { shownErgonomics } from "../ergonomics.js";
import { oneDecimal } from "../stat-strip.js";
import { listNames } from "./areas.js";
import { PartPicture } from "./part-picture.js";
import type { FittedPart } from "./swap-options.js";

export interface SwapQuestion {
  /** The part going on. */
  readonly itemId: string;
  readonly path: string;
  readonly swap: SwapPlanned;
  /** What comes off besides the part it replaces. */
  readonly lost: readonly FittedPart[];
  /** How many parts go to the tray, the replaced one included. */
  readonly aside: number;
  /** Parts that stay on, moved across to the new one. */
  readonly moved: readonly string[];
  /** Of what comes off, the parts the player locked. */
  readonly locked: readonly string[];
  readonly before: BuildFigures;
  readonly after: BuildFigures;
}

export interface BuildFigures {
  readonly spec: WeaponSpec;
  /** `null` when it is not known. */
  readonly priceRUB: number | null;
  /** Item ids the price leaves out, because the player cannot buy them. */
  readonly leftOut: readonly string[];
}

/**
 * Asks before a swap takes other parts off: which ones, what moves across, why, and the build
 * before and after. It opens at the top of the panel and takes the focus; Escape cancels.
 */
export function SwapDialog({
  question,
  nameOf,
  onConfirm,
  onCancel,
}: {
  question: SwapQuestion;
  nameOf: (itemId: string) => string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const titleId = useId();
  const bodyId = useId();
  const box = useRef<HTMLElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    confirm.current?.focus({ preventScroll: true });
    box.current?.scrollIntoView?.({ block: "nearest" });
  }, []);

  const { itemId, swap, lost, moved, locked, before, after, aside } = question;
  const name = nameOf(itemId);
  const clash = swap.clashes[0];
  const why =
    clash === undefined
      ? moved.length > 0
        ? "The rest have nowhere to go on it."
        : "They have nowhere to go on it."
      : `It clashes with ${nameOf(clash.withItemId)}, so that and anything on it ${lost.length === 1 ? "comes" : "come"} off.`;
  return (
    // Escape is a shortcut for the Cancel button.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section
      ref={box}
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onCancel();
      }}
      className="scroll-mt-4 rounded-[var(--radius-panel)] border border-[var(--color-worse)] bg-[var(--color-ask)] p-3.5"
    >
      <h3 id={titleId} className="text-base font-semibold leading-snug">
        {lost.length === 1 ? "One part comes" : `${lost.length} parts come`} off if you fit the{" "}
        {name}
      </h3>
      <div id={bodyId}>
        {locked.length > 0 && (
          <p className="mt-2 text-sm font-semibold text-[var(--color-worse)]">
            You locked {listNames(locked.map(nameOf))}.{" "}
            {locked.length === 1 ? "It comes" : "They come"} off too.
          </p>
        )}
        <ul className="my-2.5 grid grid-cols-2 gap-x-2.5 gap-y-1.5">
          {lost.map((p) => (
            <li key={p.path} className="flex min-w-0 items-center gap-2 text-13">
              <PartPicture itemId={p.itemId} className="h-8 w-8 bg-[var(--color-bench)]" />
              <span className="truncate">{nameOf(p.itemId)}</span>
            </li>
          ))}
        </ul>
        <p className="text-13 text-[var(--color-foreground-2)]">
          {moved.length > 0 &&
            `${listNames(moved.map(nameOf))} ${moved.length === 1 ? "moves" : "move"} across. `}
          {why}
        </p>
        <dl className="my-2.5 grid grid-cols-[96px_1fr] gap-x-2 gap-y-1 text-13">
          <Figure
            label="Ergonomics"
            from={shownErgonomics(before.spec.ergonomics)}
            to={shownErgonomics(after.spec.ergonomics)}
            format={oneDecimal}
          />
          <Figure
            label="Recoil"
            from={before.spec.verticalRecoil}
            to={after.spec.verticalRecoil}
            format={oneDecimal}
            lowerIsBetter
          />
          <Figure
            label="Weight, kg"
            from={before.spec.weight}
            to={after.spec.weight}
            format={(v) => v.toFixed(2)}
            lowerIsBetter
          />
          {before.priceRUB !== null && after.priceRUB !== null && (
            <Figure
              label="Price"
              from={before.priceRUB}
              to={after.priceRUB}
              format={formatRub}
              lowerIsBetter
            />
          )}
        </dl>
        {before.priceRUB !== null && after.priceRUB !== null && after.leftOut.length > 0 && (
          <p className="mb-2.5 text-13 text-[var(--color-worse)]">
            The price leaves out {listNames(after.leftOut.map((id) => `the ${nameOf(id)}`))}, which
            you can&apos;t buy yet.
          </p>
        )}
      </div>
      <div className="flex gap-2">
        <Button ref={confirm} className="h-11 flex-1" onClick={onConfirm}>
          Fit it, set {aside} aside
        </Button>
        <Button variant="secondary" className="h-11" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </section>
  );
}

function Figure({
  label,
  from,
  to,
  format,
  lowerIsBetter = false,
}: {
  label: string;
  from: number;
  to: number;
  format: (value: number) => string;
  lowerIsBetter?: boolean;
}) {
  const same = format(from) === format(to);
  const better = lowerIsBetter ? to < from : to > from;
  return (
    <>
      <dt className="text-[var(--color-muted-foreground)]">{label}</dt>
      <dd className="font-mono tabular-nums">
        {format(from)} to{" "}
        <span
          className={cn(
            !same && (better ? "text-[var(--color-better)]" : "text-[var(--color-worse)]"),
          )}
        >
          {format(to)}
          {!same && <span className="sr-only"> ({better ? "better" : "worse"})</span>}
        </span>
      </dd>
    </>
  );
}
