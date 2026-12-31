import { useId, useState, type KeyboardEvent, type MouseEvent } from "react";
import type { AttachablePart, ItemAvailability, SlotNode } from "@tarkov/data";
import { cn, focusRing } from "@tarkov/ui";
import { adaptMod } from "../../data-adapters/adapters.js";
import { useQuestName } from "../quest-names.js";
import { AREAS, areaOf, indentOf, parentPath, slotKind, type Area } from "./areas.js";
import { PartPicture } from "./part-picture.js";
import { needsLine } from "./where-to-buy.js";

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
  onToggleLock: (path: string) => void;
}

/** The board's columns when there is room for four. */
export const COLUMNS: readonly (readonly Area[])[] = [
  ["Barrel", "Lights"],
  ["Handguard"],
  ["Sights"],
  ["Body", "Stock"],
];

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

/** The DOM id of a slot's card, for putting focus back on it. */
export function cardId(boardId: string, path: string): string {
  return `${boardId}-${path.replaceAll("/", "-")}`;
}

/**
 * Every part of the build and every open slot, grouped by area. One list to the keyboard: up and
 * down move through all of it, Enter opens the card's swap list, and Tab reaches the current
 * card's lock.
 */
export function PartsBoard({ id, ...props }: PartsBoardProps & { id: string }) {
  const { slots, selected } = props;
  const groups = AREAS.map((area) => ({
    area,
    slots: slots.filter((s) => areaOf(s.path) === area),
  })).filter((g) => g.slots.length > 0);
  const order = groups.flatMap((g) => g.slots.map((s) => s.path));
  const [focused, setFocused] = useState<string | null>(null);
  const tabStop =
    focused !== null && order.includes(focused) ? focused : (selected ?? order[0] ?? null);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const at = order.findIndex((path) => cardId(id, path) === (e.target as HTMLElement).id);
    if (at < 0) return;
    const to =
      e.key === "ArrowDown"
        ? at + 1
        : e.key === "ArrowUp"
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
    // Arrow keys only move between native buttons, which work without them.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section
      aria-label="All parts"
      onKeyDown={onKeyDown}
      className="grid gap-x-3 gap-y-3.5 text-[var(--color-bench-ink)] @min-[34rem]:grid-cols-2 @min-[54rem]:grid-cols-4"
    >
      {COLUMNS.map((areas) => {
        const shown = groups.filter((g) => areas.includes(g.area));
        return shown.length === 0 ? null : (
          <div key={areas[0]} className="grid min-w-0 content-start gap-3.5">
            {shown.map((g) => (
              <AreaGroup
                key={g.area}
                {...props}
                id={id}
                area={g.area}
                slots={g.slots}
                tabStop={tabStop}
                onFocusCard={setFocused}
              />
            ))}
          </div>
        );
      })}
    </section>
  );
}

function AreaGroup({
  id,
  area,
  slots,
  tabStop,
  onFocusCard,
  ...props
}: PartsBoardProps & {
  id: string;
  area: Area;
  tabStop: string | null;
  onFocusCard: (path: string) => void;
}) {
  const headingId = useId();
  const fitted = slots.filter((s) => props.attachments[s.path] !== undefined).length;
  const open = slots.length - fitted;
  return (
    <section aria-labelledby={headingId}>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <h3 id={headingId} className="text-sm font-semibold">
          {area}
        </h3>
        <span className="text-13 text-[var(--color-bench-ink-2)]">
          {fitted} fitted{open > 0 && `, ${open} open`}
        </span>
      </div>
      <ul className="grid gap-1">
        {slots.map((slot) => (
          <Card
            key={slot.path}
            {...props}
            id={cardId(id, slot.path)}
            slot={slot}
            tabbable={slot.path === tabStop}
            onFocus={() => onFocusCard(slot.path)}
          />
        ))}
      </ul>
    </section>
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
  onToggleLock,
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
  const on = path === selected;
  const tabIndex = tabbable ? 0 : -1;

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

  let detail: string;
  let bad = false;
  if (part === undefined || itemId === undefined) {
    const count = slot.allowedItems.length;
    detail = away ?? (count === 0 ? "Nothing fits" : `${count} fit`);
  } else {
    const clash = clashOf(path);
    const availability = cannotBuy.includes(itemId) ? availabilityOf(itemId) : null;
    bad = clash !== null || availability !== null;
    detail =
      clash !== null
        ? `Clashes with ${clash}`
        : availability !== null
          ? availability.available
            ? "You can't buy this yet"
            : needsLine(availability, questName)
          : [away, partEffect(part, baseRecoil)].filter(Boolean).join(", ");
  }

  const select = (e: MouseEvent) => onSelect(path, e.detail === 0);
  const isLocked = locked.includes(path);
  const title = titles.get(path) ?? slot.name;
  return (
    <li
      data-card-path={path}
      style={{ marginLeft: indentOf(path) * 10 }}
      className={cn(
        "flex min-w-0 scroll-my-4 items-stretch rounded-[var(--radius)] border",
        on
          ? "border-[var(--color-bench-ink)] bg-[var(--color-bench-selected)]"
          : part === undefined
            ? "border-dashed border-[var(--color-bench-line)] hover:bg-[var(--color-bench-card)]"
            : "border-transparent bg-[var(--color-bench-card)] hover:border-[var(--color-bench-line)]",
      )}
    >
      <button
        type="button"
        id={id}
        tabIndex={tabIndex}
        aria-pressed={on}
        aria-label={`${part === undefined ? addLabel(title) : `${title}: ${part.shortName}`}, ${detail}`}
        title={part?.name}
        onFocus={onFocus}
        onClick={select}
        className={cn(
          "flex min-h-12 min-w-0 flex-1 items-center gap-2 rounded-[var(--radius)] py-[3px] pl-1 pr-1.5 text-left",
          focusRing,
        )}
      >
        {itemId === undefined ? (
          <span aria-hidden className="w-10 shrink-0" />
        ) : (
          <PartPicture itemId={itemId} className="h-10 w-10" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold leading-tight">
            {part === undefined ? addLabel(title) : part.shortName}
          </span>
          <span
            className={cn(
              "block truncate text-12 leading-tight",
              bad ? "text-[var(--color-bench-bad)]" : "text-[var(--color-bench-ink-2)]",
            )}
          >
            {detail}
          </span>
        </span>
      </button>
      {part !== undefined && (
        <button
          type="button"
          tabIndex={tabIndex}
          aria-pressed={isLocked}
          aria-label={`Lock ${part.shortName}`}
          title={isLocked ? "Auto build leaves this alone" : "Auto build may change this"}
          onClick={() => onToggleLock(path)}
          className={cn(
            "grid w-8 shrink-0 place-items-center rounded-[var(--radius)] max-lg:w-11",
            focusRing,
          )}
        >
          <LockIcon closed={isLocked} />
        </button>
      )}
    </li>
  );
}

function addLabel(title: string): string {
  return title.startsWith("Chamber")
    ? title.replace("Chamber", "Load chamber")
    : `Add ${title.toLowerCase()}`;
}

function LockIcon({ closed }: { closed: boolean }) {
  return (
    <svg
      aria-hidden
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      className={closed ? undefined : "opacity-60"}
    >
      <rect x="2.5" y="6" width="9" height="6.5" rx="1.2" fill={closed ? "currentColor" : "none"} />
      <path d={closed ? "M4.5 6V4.2a2.5 2.5 0 0 1 5 0V6" : "M4.5 6V3.7a2.5 2.5 0 0 1 4.9-.7"} />
    </svg>
  );
}
