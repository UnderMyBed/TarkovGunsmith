import type { ReactNode } from "react";
import type { WeaponSpec } from "@tarkov/ballistics";
import type { MountedMagazine } from "@tarkov/data";
import { cn, focusRing } from "@tarkov/ui";
import { signedPercent } from "../figures.js";
import type { BenchStat } from "./bench-stats.js";

/** The seven figures a build is judged by, each with how it compares with the default preset. */
export function StatRow({ stats }: { stats: readonly BenchStat[] }) {
  return (
    <dl
      aria-label="Build stats"
      className="grid min-w-0 flex-1 grid-cols-4 py-0.5 @min-[54rem]:grid-cols-[repeat(6,minmax(0,1fr))_minmax(0,1.3fr)]"
    >
      {stats.map((s) => (
        <div
          key={s.label}
          className="min-w-0 py-2 pl-2 last:col-span-2 sm:pl-4 @min-[54rem]:last:col-span-1"
        >
          <dt className="whitespace-nowrap text-12 text-[var(--color-muted-foreground)] max-sm:text-11 max-sm:tracking-tight">
            {s.label}
          </dt>
          <dd
            title={s.title}
            className="whitespace-nowrap font-mono text-20 font-medium leading-[1.25] tabular-nums max-sm:text-base"
          >
            {s.value}
          </dd>
          <dd
            className={cn(
              "truncate text-12 max-sm:text-11",
              s.direction === "better" && "text-[var(--color-better)]",
              s.direction === "worse" && "text-[var(--color-worse)]",
              s.direction === null && "text-[var(--color-muted-foreground)]",
            )}
            title={s.note}
          >
            {s.note || "\u00a0"}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The stats the row leaves out, folded away under it. */
export function MoreStats({
  spec,
  magazine,
}: {
  spec: WeaponSpec;
  magazine: MountedMagazine | null;
}) {
  return (
    <details className="group min-w-0">
      <summary
        className={cn(
          "w-fit cursor-pointer rounded-[var(--radius)] py-2 text-13 max-lg:py-3 text-[var(--color-primary-text)]",
          focusRing,
        )}
      >
        More stats
      </summary>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 pb-2 pt-1 @min-[34rem]:grid-cols-4">
        <More label="Muzzle velocity">
          {spec.muzzleVelocity === null
            ? signedPercent(spec.velocityModifier)
            : `${Math.round(spec.muzzleVelocity)} m/s`}
          {spec.muzzleVelocityAmmo !== null && ` with ${spec.muzzleVelocityAmmo}`}
        </More>
        <More label="Fire rate">{spec.fireRate} rounds a minute</More>
        <More label="Effective distance">{spec.effectiveDistance} m</More>
        {magazine === null ? (
          <More label="Magazine">None fitted</More>
        ) : (
          <>
            <More label="Magazine">{magazine.capacity} rounds</More>
            <More label="Load and unload time">{signedPercent(magazine.loadModifier * 100)}</More>
            <More label="Malfunction chance">
              {Number((magazine.malfunctionChance * 100).toFixed(1))}%
            </More>
          </>
        )}
      </dl>
    </details>
  );
}

function More({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-12 text-[var(--color-muted-foreground)]">{label}</dt>
      <dd className="text-sm tabular-nums">{children}</dd>
    </div>
  );
}
