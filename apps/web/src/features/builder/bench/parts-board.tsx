import { useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { AttachablePart, ItemAvailability, SlotNode } from "@tarkov/data";
import { cn, focusRing } from "@tarkov/ui";
import { adaptMod } from "../../data-adapters/adapters.js";
import { useQuestName } from "../quest-names.js";
import { areaOf, parentPath, slotKind } from "./areas.js";
import { PartTile } from "./part-tile.js";
import { PartZones } from "./part-zones.js";
import { needsLine } from "./where-to-buy.js";
import { zonesOf } from "./zones.js";

export interface PartsBoardProps {
  /** Every slot the build shows, in slot order. */
  slots: readonly SlotNode[];
  /** What each slot is called, by path (`slotTitles`). */
  titles: ReadonlyMap<string, string>;
  attachments: Readonly<Record<string, string>>;
  parts: ReadonlyMap<string, AttachablePart>;
  /** The gun's own vertical recoil: a part's recoil modifier is a share of it. */
  baseRecoil: number;
  selected: string | null;
  locked: readonly string[];
  /** Item ids the player cannot buy. */
  cannotBuy: readonly string[];
  availabilityOf: (itemId: string) => ItemAvailability;
  /** What the part at a path clashes with, or `null`. */
  clashOf: (path: string) => string | null;
  /** `viaKeyboard` when Enter or Space did it, so focus should follow to the swap list. */
  onSelect: (path: string, viaKeyboard: boolean) => void;
}

/** A signed change, or `null` when it rounds to nothing: "+0.25", "−6.2". */
export function signed(value: number, decimals: number): string | null {
  const rounded = Number(Math.abs(value).toFixed(decimals));
  return rounded === 0 ? null : `${value > 0 ? "+" : "−"}${rounded}`;
}

/** What a part itself does to the gun: "−2 ergo, −6.2 recoil". */
export function partEffect(part: AttachablePart, baseRecoil: number): string {
  const mod = adaptMod(part);
  const ergo = signed(mod.ergonomicsDelta, 2);
  const recoil = signed(mod.recoilModifier * baseRecoil, 1);
  const effects = [ergo && `${ergo} ergo`, recoil && `${recoil} recoil`].filter(Boolean);
  return effects.length === 0 ? "No stat change" : effects.join(", ");
}

/** The DOM id of a slot's tile, for putting focus back on it. */
export function cardId(boardId: string, path: string): string {
  return `${boardId}-${path.replaceAll("/", "-")}`;
}

/** What a part itself does, short enough for its tile: ergonomics, then recoil. */
function TileEffect({ part }: { part: AttachablePart }) {
  const mod = adaptMod(part);
  const ergo = signed(mod.ergonomicsDelta, 1);
  const recoil = signed(mod.recoilModifier * 100, 1);
  return (
    <span className="block truncate font-mono tracking-tight tabular-nums">
      {ergo === null && recoil === null && "0"}
      {ergo !== null && (
        <span
          className={
            mod.ergonomicsDelta > 0 ? "text-[var(--color-better)]" : "text-[var(--color-worse)]"
          }
        >
          {ergo}
        </span>
      )}{" "}
      {recoil !== null && (
        <span
          className={
            mod.recoilModifier < 0 ? "text-[var(--color-better)]" : "text-[var(--color-worse)]"
          }
        >
          {recoil}%
        </span>
      )}
    </span>
  );
}

/** How wide a tile is beside the swap panel, in px. */
const TILE = 86;

/**
 * Every part of the build and every open slot, laid out the way they sit on the gun. One list to
 * the keyboard: the arrows move through all of it, and Enter opens the slot's swap list.
 */
export function PartsBoard({ id, ...props }: PartsBoardProps & { id: string }) {
  const { attachments, selected } = props;
  const slots = props.slots.map((slot) => ({
    slot,
    path: slot.path,
    fitted: attachments[slot.path] !== undefined,
  }));
  const order = zonesOf(slots).flatMap((z) => z.slots.map((s) => s.path));
  const [focused, setFocused] = useState<string | null>(null);
  const tabStop =
    focused !== null && order.includes(focused) ? focused : (selected ?? order[0] ?? null);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const at = order.findIndex((path) => cardId(id, path) === (e.target as HTMLElement).id);
    if (at < 0) return;
    const to =
      e.key === "ArrowDown" || e.key === "ArrowRight"
        ? at + 1
        : e.key === "ArrowUp" || e.key === "ArrowLeft"
          ? at - 1
          : e.key === "Home"
            ? 0
            : e.key === "End"
              ? order.length - 1
              : null;
    if (to === null) return;
    e.preventDefault();
    const path = order[to];
    if (path !== undefined) document.getElementById(cardId(id, path))?.focus();
  };

  return (
    <PartZones
      slots={slots}
      tile={TILE}
      onKeyDown={onKeyDown}
      render={({ slot, path }) => (
        <Card
          key={path}
          {...props}
          id={cardId(id, path)}
          slot={slot}
          tabbable={path === tabStop}
          onFocus={() => setFocused(path)}
        />
      )}
    />
  );
}

function Card({
  id,
  slot,
  titles,
  tabbable,
  onFocus,
  attachments,
  parts,
  baseRecoil,
  selected,
  locked,
  cannotBuy,
  availabilityOf,
  clashOf,
  onSelect,
}: Omit<PartsBoardProps, "slots"> & {
  id: string;
  slot: SlotNode;
  tabbable: boolean;
  onFocus: () => void;
}) {
  const questName = useQuestName();
  const { path } = slot;
  const itemId = attachments[path];
  const part = itemId === undefined ? undefined : parts.get(itemId);
  const title = titles.get(path) ?? slot.name;

  const parent = parentPath(path);
  const parentPart = parent === null ? undefined : parts.get(attachments[parent] ?? "");
  // Sitting on a part of another group is worth saying; the receiver is as good as the gun.
  const away =
    parent !== null &&
    parentPart !== undefined &&
    areaOf(parent) !== areaOf(path) &&
    !slotKind(parent).startsWith("mod_reciever")
      ? `On ${parentPart.shortName}`
      : null;

  const isLocked = part !== undefined && locked.includes(path);
  let detail: (string | null)[];
  let line: ReactNode;
  let bad = false;
  if (part === undefined || itemId === undefined) {
    const count = slot.allowedItems.length;
    line = count === 0 ? "Nothing fits" : `${count} fit`;
    detail = [away, count === 0 ? "Nothing fits" : `${count} fit`];
  } else {
    const clash = clashOf(path);
    const availability = cannotBuy.includes(itemId) ? availabilityOf(itemId) : null;
    bad = clash !== null || availability !== null;
    line = clash !== null ? "Clashes" : bad ? "Can't buy yet" : <TileEffect part={part} />;
    detail =
      clash !== null
        ? [`Clashes with ${clash}`]
        : availability !== null
          ? [availability.available ? "You can't buy this yet" : needsLine(availability, questName)]
          : [away, partEffect(part, baseRecoil)];
  }
  if (isLocked) detail.push("Locked");

  const on = path === selected;
  const select = (e: MouseEvent) => onSelect(path, e.detail === 0);
  return (
    <li data-card-path={path} className="min-w-0 scroll-my-4">
      <button
        type="button"
        id={id}
        tabIndex={tabbable ? 0 : -1}
        aria-pressed={on}
        aria-label={[
          part === undefined ? addLabel(title) : `${title}: ${part.shortName}`,
          ...detail,
        ]
          .filter(Boolean)
          .join(", ")}
        title={part?.name}
        onFocus={onFocus}
        onClick={select}
        className={cn("group block w-full rounded-[var(--radius)] text-left", focusRing)}
      >
        <PartTile
          slot={title.replace(/ \d+$/, "")}
          itemId={itemId ?? null}
          name={part?.shortName}
          selected={on}
          locked={isLocked}
          bad={bad}
        >
          {line}
        </PartTile>
      </button>
    </li>
  );
}

function addLabel(title: string): string {
  return title.startsWith("Chamber")
    ? title.replace("Chamber", "Load chamber")
    : `Add ${title.toLowerCase()}`;
}
