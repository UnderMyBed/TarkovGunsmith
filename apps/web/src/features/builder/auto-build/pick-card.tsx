import type { ReactNode } from "react";
import { slotAtPath, type BuildPrice, type WeaponTree } from "@tarkov/data";
import type { WeaponSpec } from "@tarkov/ballistics";
import { Button, cn, focusRing } from "@tarkov/ui";
import { formatRub } from "../build-price.js";
import { oneDecimal } from "../figures.js";
import { shownErgonomics } from "../ergonomics.js";
import { listNames, slotName } from "../bench/areas.js";
import { Figure } from "../bench/figure.js";
import { changesBetween, type AutoPoint, type PartChange } from "./curve.js";

/** Your build, as every pick is measured against it. */
export interface Yours {
  readonly attachments: Readonly<Record<string, string>>;
  readonly spec: WeaponSpec;
  /** What its parts cost under the run's limits, or `null` when that is not known. */
  readonly priceRUB: number | null;
}

export interface PickCardProps {
  title: string;
  point: AutoPoint;
  yours: Yours;
  /** What the build costs, or `null` until prices are in. */
  price: BuildPrice | null;
  dearest: { readonly itemId: string; readonly priceRUB: number } | null;
  /** Parts of it the player can't buy, besides the locked ones its price leaves out. */
  cannotBuy: readonly string[];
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
  cannotBuy,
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
  const total = price?.status === "priced" ? price.totalRUB : null;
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
              {same || price === null ? "" : priceDifference(total, yours.priceRUB)}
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
            {total !== null && yours.priceRUB !== null && (
              <Figure
                label="Price"
                from={yours.priceRUB}
                to={total}
                format={formatRub}
                lowerIsBetter
              />
            )}
          </dl>
          {dearest !== null && (
            <Note>
              The dearest new part is the {nameOf(dearest.itemId)}, {formatRub(dearest.priceRUB)}.
            </Note>
          )}
          {point.unpricedLocks.length > 0 && (
            <Note>
              It keeps {listNames(point.unpricedLocks.map((id) => `the ${nameOf(id)}`))}, which you
              can&apos;t buy. The price leaves {point.unpricedLocks.length === 1 ? "it" : "them"}{" "}
              out.
            </Note>
          )}
          {price?.status === "unknown" && (
            <Note worse>
              No known price for {listNames(price.unpriced.map((id) => `the ${nameOf(id)}`))}.
            </Note>
          )}
          {cannotBuy.length > 0 && (
            <Note worse>
              You can&apos;t buy {listNames(cannotBuy.map((id) => `the ${nameOf(id)}`))} yet.
            </Note>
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
