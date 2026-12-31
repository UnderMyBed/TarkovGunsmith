import { useMemo, useRef, useState, type ReactNode } from "react";
import type { BuilderSnapshot, QuestBuild } from "@tarkov/data";
import { Button } from "@tarkov/ui";
import { listNames } from "../bench/areas.js";
import { priceBench } from "../bench/bench-price.js";
import { presetName } from "../bench/picture.js";
import type { BenchParts } from "../bench/swap-options.js";
import { coversOf, formatRub, totalOf } from "../build-price.js";
import type { UseBuilderStateResult } from "../useBuilderState.js";
import { partsOn, questBuildInput } from "./quest-build.js";
import { useFindBuild } from "./use-find-build.js";

export interface PassingBuildProps {
  build: QuestBuild;
  partTypes: BuilderSnapshot["gunsmith"]["partTypes"];
  builder: UseBuilderStateResult;
  bench: BenchParts;
  /** Open these parts as a new build. `false` when the browser won't store it. */
  onOpen: (attachments: Readonly<Record<string, string>>) => boolean;
}

/** Looks for a build that passes the quest, for a player whose own doesn't, and offers it. */
export function PassingBuild({ build, partTypes, builder, bench, onOpen }: PassingBuildProps) {
  const { gate, weaponPresets: presets, prices } = builder;
  const waiting = prices.state === "loading";
  const input = useMemo(
    () => (waiting ? null : questBuildInput(build, partTypes, bench, presets, gate)),
    [waiting, build, partTypes, bench, presets, gate],
  );
  const run = useFindBuild(input);
  const opened = useRef(false);
  const [refused, setRefused] = useState(false);

  if (run.state === "running") {
    return <Box>Looking for a build that passes…</Box>;
  }
  if (run.state === "error") {
    return (
      <Box>
        Looking for a build that passes didn&apos;t work.
        <Button variant="secondary" className="mt-3 h-11 w-full" onClick={run.retry}>
          Try again
        </Button>
      </Box>
    );
  }
  if (!run.result.ok) {
    return (
      <Box>
        {run.result.reason === "none"
          ? "No build of this gun can pass this quest."
          : "We couldn’t find a build that passes. There may still be one."}
      </Box>
    );
  }

  const { attachments, proven } = run.result;
  const parts = partsOn(attachments, bench);
  const { price, leftOut } = priceBench(gate, bench.weapon, parts, presets);
  const total = prices.state === "ready" ? totalOf(price) : null;
  const preset = presets.find((p) => price.status !== "unobtainable" && p.id === price.presetId);
  const supplied = new Map(coversOf(price, presets));
  const toBuy = parts.filter(({ id }) => {
    const left = supplied.get(id) ?? 0;
    supplied.set(id, left - 1);
    return left <= 0;
  }).length;
  const names = listNames(
    leftOut.map((id) => `the ${bench.parts.get(id)?.shortName ?? "part it needs"}`),
  );
  const it = leftOut.length === 1 ? "it" : "them";
  return (
    <Box heading={`A build that passes${total === null ? "" : `, for ${formatRub(total)}`}`}>
      <p>
        {preset === undefined
          ? `${parts.length} ${parts.length === 1 ? "part" : "parts"}. `
          : `Buy the ${presetName(preset, bench.weapon.shortName)} gun${toBuy === 0 ? "" : ` and ${toBuy} ${toBuy === 1 ? "part" : "parts"} for it`}. `}
        {!proven && "There may be a cheaper one. "}
        Your own build stays as it is.
      </p>
      {price.status === "unobtainable" && (
        <p className="mt-1.5 text-[var(--color-worse)]">You can&apos;t buy this gun yet.</p>
      )}
      {leftOut.length > 0 && (
        <p className="mt-1.5 text-[var(--color-worse)]">
          You can&apos;t buy {names} yet. The price leaves {it} out.
        </p>
      )}
      <Button
        className="mt-3 h-11 w-full"
        onClick={() => {
          if (opened.current) return;
          opened.current = onOpen(attachments);
          setRefused(!opened.current);
        }}
      >
        Open it as a new build
      </Button>
      {refused && (
        <p role="alert" className="mt-2 text-[var(--color-destructive)]">
          This browser didn&apos;t let us save the build. Its storage is full or turned off.
        </p>
      )}
    </Box>
  );
}

/** Every state is this same element, so a screen reader hears it change. */
function Box({ heading, children }: { heading?: string; children: ReactNode }) {
  return (
    <div
      aria-live="polite"
      className="mt-4 rounded-[var(--radius)] border border-[var(--color-border-strong)] bg-[var(--color-selected)] px-3.5 py-3 text-13 text-[var(--color-foreground-2)]"
    >
      {heading !== undefined && (
        <h3 className="mb-0.5 text-sm font-semibold text-[var(--color-foreground)]">{heading}</h3>
      )}
      {children}
    </div>
  );
}
