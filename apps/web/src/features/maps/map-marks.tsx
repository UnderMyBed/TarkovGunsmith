import { memo, type MouseEvent } from "react";
import { cn } from "@tarkov/ui";
import type { PlacedMark } from "./mark-layout.js";
import { MarkShape } from "./mark-shape.js";

/** Everything on a map's drawing, where `layOutMarks` put it. */
export const MapMarks = memo(function MapMarks({
  marks,
  isBig,
  onPress,
}: {
  marks: readonly PlacedMark[];
  /** With the lists out of reach, every mark in view can be tabbed to. */
  isBig: boolean;
  onPress: (mark: PlacedMark, event: MouseEvent) => void;
}) {
  return marks.map((mark) => (
    <MarkItem
      key={mark.key}
      mark={mark}
      // Doors are in no list, so the map is the only way to them.
      isStop={mark.isInView && (isBig || mark.kind === "lock")}
      onPress={onPress}
    />
  ));
});

const LAYER: Readonly<Record<PlacedMark["kind"], string>> = {
  stash: "z-[1]",
  lock: "z-[2]",
  boss: "z-[4]",
  exit: "z-[5]",
  transit: "z-[5]",
  switch: "z-[6]",
  quest: "z-[7]",
};

function MarkItem({
  mark,
  isStop,
  onPress,
}: {
  mark: PlacedMark;
  isStop: boolean;
  onPress: (mark: PlacedMark, event: MouseEvent) => void;
}) {
  const { kind, x, y, name, isOn, isDim, line, label, labelAt } = mark;
  const at = { left: x, top: y };
  const isFaded = isDim && !isOn;
  // Under everything on the floor shown that is at the same spot.
  const layer = isOn ? "z-[10]" : isFaded ? "z-[2]" : LAYER[kind];
  const look = cn("absolute -translate-x-1/2 -translate-y-1/2", layer, isFaded && "opacity-40");
  const shape = <MarkShape kind={kind} text={mark.text} isOn={isOn} isMarked={mark.isMarked} />;
  return (
    <>
      {line !== null && (
        <span
          aria-hidden
          className="pointer-events-none absolute z-[3] h-0.5 origin-left bg-[var(--color-foreground-2)]"
          style={{ ...at, width: line.length, transform: `rotate(${line.degrees}deg)` }}
        />
      )}
      {mark.press === null ? (
        <span data-mark={kind} title={name} className={look} style={at}>
          {shape}
        </span>
      ) : (
        <button
          type="button"
          data-mark={kind}
          data-mark-key={mark.key}
          title={name}
          aria-label={name}
          aria-pressed={isOn}
          tabIndex={isStop ? 0 : -1}
          onClick={(event) => onPress(mark, event)}
          className={cn(
            look,
            "after:absolute after:-inset-[9px] after:content-['']",
            "rounded-[4px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-ring)]",
          )}
          style={at}
        >
          {shape}
        </button>
      )}
      {labelAt !== null && (
        <span
          aria-hidden
          data-mark-label=""
          className={cn(
            "pointer-events-none absolute h-5 whitespace-nowrap rounded-[4px] px-1.5 text-[12.5px] leading-5 max-[43.8125rem]:text-12",
            layer,
            isOn
              ? "bg-[var(--color-foreground)] font-semibold text-[var(--color-background)]"
              : "bg-[color-mix(in_srgb,var(--color-map)_86%,transparent)]",
            isFaded && "opacity-40",
          )}
          style={{ left: x + labelAt.x, top: y + labelAt.y }}
        >
          {label}
        </span>
      )}
    </>
  );
}
