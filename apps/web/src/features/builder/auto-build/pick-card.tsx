import type { ReactNode } from "react";
import { slotAtPath, type WeaponTree } from "@tarkov/data";
import type { WeaponSpec } from "@tarkov/ballistics";
import { Button, cn, focusRing } from "@tarkov/ui";
import { formatRub, totalOf } from "../build-price.js";
import { oneDecimal } from "../figures.js";
import { shownErgonomics } from "../ergonomics.js";
import { listNames, slotName } from "../bench/areas.js";
import type { BenchPrice } from "../bench/bench-price.js";
import { Figure } from "../bench/figure.js";
import { changesBetween, type AutoPoint, type PartChange } from "./curve.js";

/** Your build, as every pick is measured against it. */
export interface Yours {
  readonly attachments: Readonly<Record<string, string>>;
  readonly spec: WeaponSpec;
  /** What it costs, as the strip above the board says it, or `null` until prices are in. */
  readonly price: BenchPrice | null;
}

export interface PickCardProps {
  title: string;
  point: AutoPoint;
  yours: Yours;
  /** What the strip will say once it is your build, or `null` until prices are in. */
  price: BenchPrice | null;
  dearest: { readonly itemId: string; readonly priceRUB: number } | null;
  /** Item ids of the locked parts. */
  locked: readonly string[];
  /** Why it costs more than the limit it was searched with, when it does. */
  overBudget: string | null;
  tree: WeaponTree;
  nameOf: (itemId: string) => string;
  /** Say the accuracy too, for the pick that is about it. */
  accuracy?: boolean;
  open: boolean;
  onToggle: () => void;
  onUse: () => void;
  onCompare: () => void;
}

/** One build Auto build offers: what it does and costs, and, opened, everything it changes. */
export function PickCard({
  title,
  point,
  yours,
  price,
  dearest,
  locked,
  overBudget,
  tree,
  nameOf,
  accuracy = false,
  open,
  onToggle,
  onUse,
  onCompare,
}: PickCardProps) {
  const { spec, attachments } = point;
  const changes = changesBetween(yours.attachments, attachments);
  const total = totalOf(price?.price ?? null);
  const yoursRUB = totalOf(yours.price?.price ?? null);
  const the = (ids: readonly string[]) => listNames(ids.map((id) => `the ${nameOf(id)}`));
  const it = (ids: readonly string[]) => (ids.length === 1 ? "it" : "them");
  const leftOut = price?.leftOut ?? [];
  const keeps = leftOut.filter((id) => locked.includes(id));
  const brings = leftOut.filter((id) => !locked.includes(id));
  // Without this a pick can read as dearer only because yours has a part no price counts.
  const yoursLacks = (yours.price?.leftOut ?? []).filter((id) => !leftOut.includes(id));
  const same = changes.length === 0;
  return (
    <li
      className={cn(
        "rounded-[var(--radius)] border bg-[var(--color-background)]",
        open ? "border-[var(--color-primary)]" : "border-[var(--color-border-strong)]",
      )}
    >
      <h3>
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className={cn(
            "block w-full rounded-[var(--radius)] px-3 py-2.5 text-left hover:bg-[var(--color-muted)]",
            focusRing,
          )}
        >
          <span className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-semibold">{title}</span>
            <span className="shrink-0 font-mono text-13 tabular-nums">
              {same || price === null ? "" : priceDifference(total, yoursRUB)}
            </span>
          </span>{" "}
          <span className="mt-0.5 block text-13 font-normal text-[var(--color-foreground-2)]">
            {oneDecimal(shownErgonomics(spec.ergonomics))} ergo, {oneDecimal(spec.verticalRecoil)}{" "}
            recoil, {spec.weight.toFixed(2)} kg
            {accuracy && `, ${spec.accuracy.toFixed(2)} MOA`}.{" "}
            {same
              ? "This is your build."
              : `Changes ${changes.length} ${changes.length === 1 ? "part" : "parts"}.`}
          </span>
        </button>
      </h3>
      {open && !same && (
        <div className="border-t border-[var(--color-border)] px-3 pb-3 pt-2.5">
          <dl className="grid grid-cols-[96px_1fr] gap-x-2 gap-y-1 text-13">
            <Figure
              label="Ergonomics"
              from={shownErgonomics(yours.spec.ergonomics)}
              to={shownErgonomics(spec.ergonomics)}
              format={oneDecimal}
            />
            <Figure
              label="Recoil"
              from={yours.spec.verticalRecoil}
              to={spec.verticalRecoil}
              format={oneDecimal}
              lowerIsBetter
            />
            <Figure
              label="Accuracy, MOA"
              from={yours.spec.accuracy}
              to={spec.accuracy}
              format={(v) => v.toFixed(2)}
              lowerIsBetter
            />
            <Figure
              label="Weight, kg"
              from={yours.spec.weight}
              to={spec.weight}
              format={(v) => v.toFixed(2)}
              lowerIsBetter
            />
            {total !== null && yoursRUB !== null && (
              <Figure label="Price" from={yoursRUB} to={total} format={formatRub} lowerIsBetter />
            )}
          </dl>
          {dearest !== null && (
            <Note>
              The dearest new part is the {nameOf(dearest.itemId)}, {formatRub(dearest.priceRUB)}.
            </Note>
          )}
          {overBudget !== null && <Note worse>{overBudget}</Note>}
          {keeps.length > 0 && (
            <Note>
              It keeps {the(keeps)}, which you can&apos;t buy. The price leaves {it(keeps)} out.
            </Note>
          )}
          {brings.length > 0 && (
            <Note worse>
              You can&apos;t buy {the(brings)} yet. The price leaves {it(brings)} out.
            </Note>
          )}
          {yoursLacks.length > 0 && total !== null && (
            <Note>
              Your build&apos;s price leaves out {the(yoursLacks)}, which you can&apos;t buy.
            </Note>
          )}
          {price?.price.status === "unobtainable" && (
            <Note worse>You can&apos;t buy this gun yet.</Note>
          )}
          {price?.price.status === "unknown" && (
            <Note worse>No known price for {the(price.price.unpriced)}.</Note>
          )}
          <ul aria-label="What changes" className="mt-2.5 text-13">
            {changes.map((c) => (
              <li
                key={c.path}
                className="grid grid-cols-[96px_1fr] gap-x-2 border-t border-[var(--color-divider)] py-1.5"
              >
                <span className="text-[var(--color-muted-foreground)]">
                  {slotName({
                    path: c.path,
                    name:
                      slotAtPath(tree, c.to === undefined ? yours.attachments : attachments, c.path)
                        ?.name ?? "Part",
                  })}
                </span>
                <span>{changeText(c, nameOf)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex gap-2">
            <Button className="h-11 flex-1" onClick={onUse}>
              Use this build
            </Button>
            <Button variant="secondary" className="h-11" onClick={onCompare}>
              Compare
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

function Note({ children, worse = false }: { children: ReactNode; worse?: boolean }) {
  return (
    <p
      className={cn(
        "mt-2 text-13",
        worse ? "text-[var(--color-worse)]" : "text-[var(--color-foreground-2)]",
      )}
    >
      {children}
    </p>
  );
}

/** "A to B", "Adds B", "Takes off A". */
export function changeText({ from, to }: PartChange, nameOf: (id: string) => string): string {
  if (from === undefined) return `Adds ${nameOf(to!)}`;
  if (to === undefined) return `Takes off ${nameOf(from)}`;
  return `${nameOf(from)} to ${nameOf(to)}`;
}

/** "+₽264,414" against your build, or the total when yours is not known. */
export function priceDifference(total: number | null, yours: number | null): string {
  if (total === null) return "Price not known";
  if (yours === null) return formatRub(total);
  const difference = Math.round(total) - Math.round(yours);
  if (difference === 0) return "Same price";
  return `${difference > 0 ? "+" : "−"}${formatRub(Math.abs(difference))}`;
}
