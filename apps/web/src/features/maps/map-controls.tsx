import type { ReactNode, RefObject } from "react";
import { cn } from "@tarkov/ui";
import { SELECT } from "../ammo/select.js";
import { OVER_MAP } from "./use-map-gestures.js";

const BOX =
  "absolute top-2.5 z-[12] cursor-default overflow-hidden rounded-[var(--radius)] border border-[var(--color-border-strong)] bg-[var(--color-muted)]";
const PART =
  "min-h-11 min-w-11 border-t border-[var(--color-border)] first:border-t-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-ring)]";

/** "All", "2nd", "Underground": what a button has room for. */
const shortFloor = (name: string, index: number) =>
  index === 0 ? "All" : name.replace(" Floor", "");
const fullFloor = (name: string, index: number) =>
  index === 0 ? "All floors" : name.replace("Floor", "floor");

/** Which floor to look at: buttons, or a list on a phone. */
export function FloorPicker({
  floors,
  floor,
  isPhone,
  onPick,
}: {
  floors: readonly { readonly index: number; readonly name: string }[];
  floor: number;
  isPhone: boolean;
  onPick: (floor: number) => void;
}) {
  if (floors.length < 2) return null;
  if (isPhone) {
    return (
      <select
        {...OVER_MAP}
        aria-label="Floor"
        value={floor}
        onChange={(e) => onPick(Number(e.target.value))}
        className={cn(
          SELECT,
          "absolute left-2.5 top-2.5 z-[12] max-w-[min(8.5rem,calc(100%-5rem))] bg-[var(--color-muted)]",
        )}
      >
        {floors.map(({ index, name }) => (
          <option key={index} value={index}>
            {fullFloor(name, index)}
          </option>
        ))}
      </select>
    );
  }
  return (
    <div
      {...OVER_MAP}
      role="group"
      aria-label="Floor"
      className={cn(BOX, "left-2.5 grid max-h-[calc(100%-20px)] overflow-y-auto")}
    >
      {floors.map(({ index, name }) => (
        <button
          key={index}
          type="button"
          aria-label={fullFloor(name, index)}
          aria-pressed={index === floor}
          onClick={() => onPick(index)}
          className={cn(
            PART,
            "px-2 text-13",
            index === floor
              ? "bg-[var(--color-selected)] font-semibold text-[var(--color-primary-text)]"
              : "text-[var(--color-foreground-2)] hover:text-[var(--color-foreground)]",
          )}
        >
          {shortFloor(name, index)}
        </button>
      ))}
    </div>
  );
}

const ICONS = {
  whole: "M2 5V2h3M11 2h3v3M14 11v3h-3M5 14H2v-3",
  bigger: "M10 2h4v4M6 14H2v-4M14 2 9.5 6.5M2 14l4.5-4.5",
  smaller: "M9 2v5h5M7 14V9H2",
};

const Icon = ({ path }: { path: string }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden>
    <path d={path} strokeWidth="1.8" />
  </svg>
);

/** Zooming with buttons, the whole map, and the map over the whole screen. */
export function ZoomControls({
  isBig,
  toggle,
  onZoom,
  onWhole,
  onToggleBig,
}: {
  isBig: boolean;
  toggle: RefObject<HTMLButtonElement | null>;
  onZoom: (times: number) => void;
  onWhole: () => void;
  onToggleBig: () => void;
}) {
  const button = (
    label: string,
    onPress: () => void,
    content: ReactNode,
    ref?: RefObject<HTMLButtonElement | null>,
  ) => (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      onClick={onPress}
      className={cn(
        PART,
        "grid place-items-center text-xl text-[var(--color-foreground-2)] hover:text-[var(--color-primary-text)]",
      )}
    >
      {content}
    </button>
  );
  return (
    <div {...OVER_MAP} role="group" aria-label="Zoom" className={cn(BOX, "right-2.5 grid")}>
      {button("Zoom in", () => onZoom(1.7), "+")}
      {button("Zoom out", () => onZoom(1 / 1.7), "−")}
      {button("Show the whole map", onWhole, <Icon path={ICONS.whole} />)}
      {button(
        isBig ? "Close the big map" : "Make the map bigger",
        onToggleBig,
        <Icon path={isBig ? ICONS.smaller : ICONS.bigger} />,
        toggle,
      )}
    </div>
  );
}
