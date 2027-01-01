import { useState, type ReactNode } from "react";
import type { WeaponSpec } from "@tarkov/ballistics";
import { Button, cn } from "@tarkov/ui";
import { listNames } from "../bench/areas.js";
import type { BenchPrice } from "../bench/bench-price.js";
import { formatRub, totalOf } from "../build-price.js";
import { shownErgonomics } from "../ergonomics.js";
import { oneDecimal } from "../figures.js";

/** One of the two builds the table compares. */
export interface Measured {
  readonly spec: WeaponSpec;
  /** What it costs, as the build page says it, or `null` without prices. */
  readonly price: BenchPrice | null;
  /** It has no barrel, so no accuracy to show. */
  readonly barrelless: boolean;
}

export interface AutoResultProps {
  title: string;
  yours: Measured;
  theirs: Measured;
  /** It has the very parts yours has. */
  same: boolean;
  /** How many parts are new, and who sells them. */
  newParts: string;
  /** Item ids of the locked parts. */
  locked: readonly string[];
  /** The limit it was searched with, in roubles. */
  budget: number | null;
  /** It was searched for within what the player can buy, or there is no profile to keep to. */
  onlyBuyable: boolean;
  /** What of yours it leaves off and puts nothing in place of: "magazine". */
  stripped: readonly string[];
  nameOf: (itemId: string) => string;
  onLockStripped: () => void;
  onUse: () => void;
  /** `false` when the browser won't store it. */
  onNewBuild: () => boolean;
  onCompare: () => void;
}

/** The chosen build against yours, and what to do with it. */
export function AutoResult({
  title,
  yours,
  theirs,
  same,
  newParts,
  locked,
  budget,
  onlyBuyable,
  stripped,
  nameOf,
  onLockStripped,
  onUse,
  onNewBuild,
  onCompare,
}: AutoResultProps) {
  const [refused, setRefused] = useState(false);
  const total = totalOf(theirs.price?.price ?? null);
  const yoursTotal = totalOf(yours.price?.price ?? null);
  const the = (ids: readonly string[]) => listNames(ids.map((id) => `the ${nameOf(id)}`));
  const it = (ids: readonly string[]) => (ids.length === 1 ? "it" : "them");
  const leftOut = theirs.price?.leftOut ?? [];
  const keeps = leftOut.filter((id) => locked.includes(id));
  const brings = leftOut.filter((id) => !locked.includes(id));
  // Without this a pick can read as dearer only because yours has a part no price counts.
  const yoursLacks = (yours.price?.leftOut ?? []).filter((id) => !leftOut.includes(id));
  const status = theirs.price?.price;
  const one = stripped.length === 1 && stripped[0] === "magazine";
  const two = (value: number) => value.toFixed(2);

  return (
    <>
      <h2 className="text-15 font-semibold leading-snug">{title}</h2>
      <table className="mt-2 w-full border-separate border-spacing-0 font-sans text-13">
        <thead>
          <tr className="text-12 text-[var(--color-muted-foreground)]">
            <td />
            <th scope="col" className="pb-1 text-right font-normal">
              Yours
            </th>
            <th scope="col" className="pb-1 pl-3 text-right font-normal">
              This one
            </th>
          </tr>
        </thead>
        <tbody>
          <Row
            label="Ergonomics"
            from={shownErgonomics(yours.spec.ergonomics)}
            to={shownErgonomics(theirs.spec.ergonomics)}
            format={oneDecimal}
            higherIsBetter
          />
          <Row
            label="Vert. recoil"
            from={yours.spec.verticalRecoil}
            to={theirs.spec.verticalRecoil}
            format={oneDecimal}
          />
          <Row
            label="Horiz. recoil"
            from={yours.spec.horizontalRecoil}
            to={theirs.spec.horizontalRecoil}
            format={oneDecimal}
          />
          <Row
            label="Accuracy, MOA"
            from={yours.barrelless ? null : yours.spec.accuracy}
            to={theirs.barrelless ? null : theirs.spec.accuracy}
            format={two}
            none="None"
          />
          <Row label="Weight, kg" from={yours.spec.weight} to={theirs.spec.weight} format={two} />
          {theirs.price !== null && (
            <Row label="Price" from={yoursTotal} to={total} format={formatRub} none="Not known" />
          )}
        </tbody>
      </table>
      <p className="mt-2.5 text-13 text-[var(--color-muted-foreground)]">
        {same ? "This is your build." : newParts}
      </p>
      {budget !== null && total !== null && total > budget && (
        <Note worse>{overBudgetText(budget, onlyBuyable)}</Note>
      )}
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
        <Note>Your build&apos;s price leaves out {the(yoursLacks)}, which you can&apos;t buy.</Note>
      )}
      {status?.status === "unobtainable" && <Note worse>You can&apos;t buy this gun yet.</Note>}
      {status?.status === "unknown" && (
        <Note worse>No known price for {the(status.unpriced)}.</Note>
      )}
      {stripped.length > 0 && (
        <div className="mt-2.5 flex items-start justify-between gap-3 text-13">
          <p className="text-[var(--color-foreground-2)]">
            This one leaves your {listNames(stripped)} off, because{" "}
            {one ? "it doesn't" : "they don't"} help ergonomics or recoil. Lock{" "}
            {one ? "it" : "them"} to keep {one ? "it" : "them"}.
          </p>
          <Button
            variant="secondary"
            className="shrink-0 px-3 text-13 max-lg:h-11"
            onClick={onLockStripped}
          >
            Lock {one ? "it" : "them"}
          </Button>
        </div>
      )}
      <div className="mt-3.5 grid gap-2">
        <Button className="h-11" disabled={same} onClick={onUse}>
          Use this build
        </Button>
        <Button variant="secondary" className="h-11" onClick={() => setRefused(!onNewBuild())}>
          Open as a new build
        </Button>
        {refused && (
          <p role="alert" className="text-13 text-[var(--color-destructive)]">
            This browser didn&apos;t let us save the build. Its storage is full or turned off.
          </p>
        )}
        <Button variant="secondary" className="h-11" onClick={onCompare}>
          Compare with mine
        </Button>
      </div>
    </>
  );
}

/** One figure of both builds: the second coloured, and said to be better or worse. */
function Row({
  label,
  from,
  to,
  format,
  none = "",
  higherIsBetter = false,
}: {
  label: string;
  /** `null` when it has none, which `none` says. */
  from: number | null;
  to: number | null;
  format: (value: number) => string;
  none?: string;
  higherIsBetter?: boolean;
}) {
  const text = (value: number | null) => (value === null ? none : format(value));
  const better =
    from === null || to === null || format(from) === format(to)
      ? null
      : to > from === higherIsBetter;
  return (
    <tr>
      <th
        scope="row"
        className="py-[3px] text-left font-normal text-[var(--color-muted-foreground)]"
      >
        {label}
      </th>
      <td className="py-[3px] text-right font-mono tabular-nums text-[var(--color-muted-foreground)]">
        {text(from)}
      </td>
      <td
        className={cn(
          "py-[3px] pl-3 text-right font-mono tabular-nums",
          better !== null && (better ? "text-[var(--color-better)]" : "text-[var(--color-worse)]"),
        )}
      >
        {text(to)}
        {better !== null && <span className="sr-only"> ({better ? "better" : "worse"})</span>}
      </td>
    </tr>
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

/**
 * Why a build found inside the limit costs more than it. The solver counts a locked part nobody
 * sells as nothing, where the price pays for the version of the gun that brings it.
 */
function overBudgetText(budget: number, onlyBuyable: boolean): string {
  return onlyBuyable
    ? `Over your ${formatRub(budget)} limit, because a part you locked only comes with a dearer version of the gun.`
    : `Over your ${formatRub(budget)} limit at your trader levels. The search priced it with every trader open.`;
}
