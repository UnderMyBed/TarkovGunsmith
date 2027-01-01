import { Fragment, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { AttachablePart } from "@tarkov/data";
import { Button, Input, cn, focusRing } from "@tarkov/ui";
import { PartPicture } from "../bench/part-picture.js";
import type { UseBuilderStateResult } from "../useBuilderState.js";
import { MAX_KEPT, type AutoOptions, type SightChoice } from "./auto-options.js";
import { summaryOf } from "./auto-text.js";
import type { AutoOptionsState } from "./use-auto-options.js";

const SIGHT_NAMES: Readonly<Record<Exclude<SightChoice, "none">, string>> = {
  any: "Any",
  irons: "Irons",
  reddot: "Red dot",
  mid: "2–5×",
  far: "6×+",
};

const HEADING = "text-15 font-semibold leading-snug";

/**
 * What the player asks of every build. On a phone it is folded into one line until Change is
 * pressed.
 */
export function AutoOptionsForm({
  auto,
  builder,
  nameOf,
}: {
  auto: AutoOptionsState;
  builder: UseBuilderStateResult;
  nameOf: (itemId: string) => string;
}) {
  const [open, setOpen] = useState(false);
  const form = useId();
  const { options, offered } = auto;
  const off = options === null;
  const set = (next: Partial<AutoOptions>) => auto.change((o) => ({ ...o, ...next }));
  const lockedIds = builder.locked.flatMap((path) => builder.attachments[path] ?? []);
  const kept = new Set([...lockedIds, ...(options?.keep ?? [])]);
  const sights = offered?.sights ?? [];
  const magazines = offered?.magazines ?? [];
  // With no sizes to choose from "Any" is no choice, unless no magazine is asked for: then it is
  // the way to ask again, and it stays once pressed.
  const [dropped, setDropped] = useState(false);
  if (options?.magazine === null && !dropped) setDropped(true);
  const showMagazine = magazines.length > 0 || (offered?.anyMagazine === true && dropped);

  return (
    <div className="grid min-w-0 content-start gap-3">
      <section
        aria-label="What you asked for"
        className="flex items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-card)] p-3 sm:hidden"
      >
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">{open ? "Your options" : "Must have"}</h2>
          {!open && (
            <p className="text-13 text-[var(--color-muted-foreground)]">
              {off ? "Waiting for prices" : unbroken(summaryOf(options, auto.budget, kept.size))}
            </p>
          )}
        </div>
        <Button
          variant="secondary"
          className="h-11 shrink-0 px-4"
          aria-expanded={open}
          aria-controls={form}
          onClick={() => setOpen(!open)}
        >
          {open ? "Done" : "Change"}
        </Button>
      </section>
      <section
        id={form}
        aria-label="What you want"
        className={cn(
          "grid min-w-0 gap-5 rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-card)] p-3 sm:p-4",
          !open && "max-sm:hidden",
        )}
      >
        {offered !== null &&
          (offered.suppressor ||
            offered.light ||
            offered.foregrip ||
            sights.length > 0 ||
            showMagazine) && (
            <div>
              <h2 className={HEADING}>What it must have</h2>
              <div className="mt-1.5">
                {offered.suppressor && (
                  <Switch
                    on={options?.suppressor ?? false}
                    disabled={off}
                    onChange={(suppressor) => set({ suppressor })}
                  >
                    Suppressor
                  </Switch>
                )}
                {offered.light && (
                  <Switch
                    on={options?.light ?? false}
                    disabled={off}
                    onChange={(light) => set({ light })}
                  >
                    Light or laser
                  </Switch>
                )}
                {offered.foregrip && (
                  <Switch
                    on={options?.foregrip ?? false}
                    disabled={off}
                    onChange={(foregrip) => set({ foregrip })}
                  >
                    Foregrip
                  </Switch>
                )}
              </div>
              {sights.length > 0 && (
                <Choice
                  legend="Sight"
                  choices={(["any", ...sights] as const).map((value) => ({
                    value,
                    label: SIGHT_NAMES[value],
                  }))}
                  value={options?.sight ?? null}
                  disabled={off}
                  onChange={(sight) => set({ sight })}
                />
              )}
              {showMagazine && (
                <Choice
                  legend="Magazine, at least"
                  choices={([0, ...magazines] as const).map((value) => ({
                    value,
                    label: value === 0 ? "Any" : String(value),
                  }))}
                  value={options?.magazine ?? null}
                  disabled={off}
                  onChange={(magazine) => set({ magazine })}
                />
              )}
            </div>
          )}
        <div>
          <Spend auto={auto} state={builder.prices.state} />
          {builder.gate !== null && (
            <div className="mt-1.5">
              <Switch
                on={options?.onlyBuyable ?? true}
                disabled={off}
                onChange={(onlyBuyable) => set({ onlyBuyable })}
              >
                Only parts I can buy
              </Switch>
            </div>
          )}
        </div>
        <PartChoice
          parts={auto.reachable}
          kept={kept}
          full={(options?.keep.length ?? 0) >= MAX_KEPT}
          leftOut={options?.leaveOut ?? []}
          disabled={off}
          nameOf={nameOf}
          onSet={(id, to) => {
            const paths = builder.locked.filter((path) => builder.attachments[path] === id);
            // A lock is the build's own: kept until the part is let go, here or there.
            if (to !== "keep" && paths.length > 0)
              builder.dispatch({ type: "setLocks", paths, locked: false });
            const without = (ids: readonly string[]) => ids.filter((other) => other !== id);
            auto.change((o) => ({
              ...o,
              keep: to === "keep" ? [...without(o.keep), id] : without(o.keep),
              leaveOut: to === "leaveOut" ? [...without(o.leaveOut), id] : without(o.leaveOut),
            }));
          }}
        />
      </section>
    </div>
  );
}

/** A list in words that only breaks between its items, never inside "2–5× sight". */
const unbroken = (list: string) =>
  list.split(", ").map((item, i) => (
    <Fragment key={item}>
      {i > 0 && ", "}
      <span className="whitespace-nowrap">{item}</span>
    </Fragment>
  ));

/** What to spend at most. An empty field is no limit. */
function Spend({
  auto,
  state,
}: {
  auto: AutoOptionsState;
  state: UseBuilderStateResult["prices"]["state"];
}) {
  const id = useId();
  const note = auto.budgetUnread
    ? "Type an amount in roubles. Nothing is limited yet."
    : state === "error"
      ? "Prices didn't load, so there is nothing to limit."
      : null;
  return (
    <>
      <h2 className={HEADING}>
        <label htmlFor={id}>What you&apos;ll spend</label>
      </h2>
      <Input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        placeholder={state === "loading" ? "Waiting for prices" : "No limit"}
        value={auto.options?.budgetText ?? ""}
        disabled={auto.options === null || !auto.pricesReady}
        onChange={(e) => {
          const budgetText = e.target.value;
          auto.change((o) => ({ ...o, budgetText }));
        }}
        aria-invalid={auto.budgetUnread}
        aria-describedby={note === null ? undefined : `${id}-note`}
        className="mt-2 h-11 lg:h-[38px]"
      />
      {note !== null && (
        <p
          id={`${id}-note`}
          className={cn(
            "mt-1.5 text-13",
            auto.budgetUnread
              ? "text-[var(--color-worse)]"
              : "text-[var(--color-muted-foreground)]",
          )}
        >
          {note}
        </p>
      )}
    </>
  );
}

type Keeping = "keep" | "leaveOut" | null;

/** How many parts a search shows at once. */
const SHOWN = 8;

/** The parts every build keeps and the ones none may have, with a search to add to either. */
function PartChoice({
  parts,
  kept,
  full,
  leftOut,
  disabled,
  nameOf,
  onSet,
}: {
  parts: readonly AttachablePart[];
  /** Item ids kept, the build's locked parts first. */
  kept: ReadonlySet<string>;
  /** No more parts can be kept. */
  full: boolean;
  leftOut: readonly string[];
  disabled: boolean;
  nameOf: (itemId: string) => string;
  onSet: (itemId: string, to: Keeping) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const found = useMemo(() => {
    const words = search.trim().toLowerCase().split(/\s+/);
    if (words[0] === "") return null;
    return parts.filter((p) => {
      const name = `${p.shortName} ${p.name}`.toLowerCase();
      return words.every((word) => name.includes(word));
    });
  }, [parts, search]);
  const chip = (itemId: string, verb: string) => (
    <li key={`${verb}:${itemId}`} className="min-w-0">
      <button
        type="button"
        disabled={disabled}
        aria-label={`${verb} ${nameOf(itemId)}, remove`}
        onClick={() => {
          onSet(itemId, null);
          // Its button goes with it.
          input.current?.focus();
        }}
        className={cn(
          "flex min-h-8 max-w-full items-center gap-1.5 rounded-[var(--radius)] border px-2.5 py-1 text-left text-13 font-semibold max-lg:min-h-11",
          verb === "Keep"
            ? "border-[var(--color-primary)] bg-[var(--color-selected)]"
            : "border-[var(--color-border-strong)] bg-[var(--color-background)]",
          focusRing,
        )}
      >
        <span className="min-w-0 break-words">
          {verb} {nameOf(itemId)}
        </span>
        <svg
          aria-hidden
          viewBox="0 0 10 10"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          className="h-2.5 w-2.5 shrink-0"
        >
          <path d="m1.5 1.5 7 7m0-7-7 7" />
        </svg>
      </button>
    </li>
  );

  return (
    <div className="@container min-w-0">
      <h2 className={HEADING}>
        <label htmlFor={id}>Parts to keep or leave out</label>
      </h2>
      <Input
        ref={input}
        id={id}
        type="search"
        autoComplete="off"
        placeholder="Search parts"
        value={search}
        disabled={disabled}
        onChange={(e) => setSearch(e.target.value)}
        className="mt-2 h-11 lg:h-[38px]"
      />
      <p role="status" className="sr-only">
        {found !== null && (found.length === 1 ? "1 part found" : `${found.length} parts found`)}
      </p>
      {found !== null && (
        <div className="mt-2 text-13">
          {found.length === 0 && (
            <p className="text-[var(--color-muted-foreground)]">No part this gun takes matches.</p>
          )}
          {/* Scrolls by itself, so a search leaves the page its height. Every row has a button,
              which is how the keyboard gets there. */}
          <ul
            aria-label="Parts found"
            className="max-h-[12.5rem] overflow-y-auto sm:max-h-[26rem] overscroll-contain px-0.5"
          >
            {found.slice(0, SHOWN).map((part) => (
              <li
                key={part.id}
                className="grid grid-cols-[40px_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1 border-t border-[var(--color-border)] py-1.5 @min-[20rem]:grid-cols-[40px_minmax(0,1fr)_auto]"
              >
                <PartPicture itemId={part.id} className="h-8 self-start p-0.5" />
                <span className="break-words text-12 leading-tight">{part.name}</span>
                <span className="col-start-2 flex gap-1.5 @min-[20rem]:col-start-3">
                  <Toggle
                    on={kept.has(part.id)}
                    disabled={disabled || (full && !kept.has(part.id))}
                    label={`Keep ${part.shortName}`}
                    onToggle={(on) => onSet(part.id, on ? "keep" : null)}
                  >
                    Keep
                  </Toggle>
                  <Toggle
                    on={leftOut.includes(part.id)}
                    disabled={disabled}
                    label={`Leave out ${part.shortName}`}
                    onToggle={(on) => onSet(part.id, on ? "leaveOut" : null)}
                  >
                    Leave out
                  </Toggle>
                </span>
              </li>
            ))}
          </ul>
          {found.length > SHOWN && (
            <p className="border-t border-[var(--color-border)] py-2 text-[var(--color-muted-foreground)]">
              {found.length - SHOWN} more. Type more of the name to find one.
            </p>
          )}
        </div>
      )}
      {full && (
        <p className="mt-2 text-13 text-[var(--color-foreground-2)]">
          You can keep {MAX_KEPT} parts at most. Remove one to keep another.
        </p>
      )}
      {kept.size + leftOut.length > 0 && (
        <ul aria-label="Kept and left out" className="mt-2 flex flex-wrap gap-1.5">
          {[...kept].map((itemId) => chip(itemId, "Keep"))}
          {leftOut.map((itemId) => chip(itemId, "Leave out"))}
        </ul>
      )}
    </div>
  );
}

function Toggle({
  on,
  label,
  disabled,
  onToggle,
  children,
}: {
  on: boolean;
  label: string;
  disabled: boolean;
  onToggle: (on: boolean) => void;
  children: string;
}) {
  return (
    <Button
      variant="secondary"
      aria-pressed={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onToggle(!on)}
      className={cn(
        "h-7 px-2 text-12 max-lg:h-11",
        on &&
          "border-[var(--color-primary)] bg-[var(--color-selected)] font-semibold text-[var(--color-primary-text)]",
      )}
    >
      {children}
    </Button>
  );
}

/** The control itself lies over its row, so the whole row takes the press and shows the focus. */
const OVERLAY = cn(
  "peer absolute inset-0 h-full w-full cursor-pointer appearance-none rounded-[var(--radius)] disabled:cursor-not-allowed",
  focusRing,
);

function Switch({
  on,
  disabled,
  onChange,
  children,
}: {
  on: boolean;
  disabled: boolean;
  onChange: (on: boolean) => void;
  children: string;
}) {
  return (
    <label className="relative flex min-h-[38px] items-center justify-between gap-3 text-sm max-lg:min-h-11">
      <input
        type="checkbox"
        role="switch"
        checked={on}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className={OVERLAY}
      />
      <span className="peer-disabled:opacity-50">{children}</span>
      <span
        aria-hidden
        className="h-[22px] w-[38px] shrink-0 rounded-full bg-[var(--color-border-strong)] p-[3px] transition-colors peer-checked:bg-[var(--color-primary)] peer-disabled:opacity-50 peer-checked:*:translate-x-4 peer-checked:*:bg-[var(--color-primary-foreground)]"
      >
        <span className="block h-4 w-4 rounded-full bg-[var(--color-foreground-2)] transition-transform" />
      </span>
    </label>
  );
}

/** One of several, or none: nothing is chosen while `value` is not among the choices. */
function Choice<T extends string | number>({
  legend,
  choices,
  value,
  disabled,
  onChange,
}: {
  legend: string;
  choices: readonly { readonly value: T; readonly label: ReactNode }[];
  value: T | "none" | null;
  disabled: boolean;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset disabled={disabled} className="mt-3 min-w-0 disabled:opacity-50">
      <legend className="mb-1.5 text-13 text-[var(--color-foreground-2)]">{legend}</legend>
      <div className="flex rounded-[var(--radius)] border border-[var(--color-border-strong)]">
        {choices.map((choice) => (
          <label
            key={choice.value}
            className="relative flex min-w-0 flex-auto border-l border-[var(--color-border-strong)] text-13 first:border-l-0"
          >
            <input
              type="radio"
              name={name}
              checked={choice.value === value}
              onChange={() => onChange(choice.value)}
              className={OVERLAY}
            />
            <span className="flex h-9 flex-1 items-center justify-center whitespace-nowrap px-1.5 peer-checked:bg-[var(--color-selected)] peer-checked:font-semibold peer-checked:text-[var(--color-primary-text)] max-lg:h-11">
              {choice.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
