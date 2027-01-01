import { useId, useState } from "react";
import type { AmmoData } from "@tarkov/data";
import { Card, cn, focusRing } from "@tarkov/ui";
import { caliberName } from "../builds/calibers.js";
import { Segmented } from "../profile/segmented.js";
import { armorText } from "./ammo-text.js";
import { ARMOR_CLASSES } from "./armor.js";
import { ArmorPicker } from "./armor-picker.js";
import { SELECT } from "./select.js";
import { ALL_CALIBERS, type AmmoBoardState } from "./use-ammo-board.js";

const CLASS_OPTIONS = ARMOR_CLASSES.map((value) =>
  value === 0
    ? { value, label: "No armor", short: "None" }
    : { value, label: `Class ${value}`, short: String(value) },
);
const CONDITIONS = [
  { value: 1, label: "New" },
  { value: 0.75, label: "75%" },
  { value: 0.5, label: "50%" },
] as const;
const LABEL = "mb-1.5 text-13 text-[var(--color-muted-foreground)]";

/** What the player shoots, and what it has to get through. */
export function Scenario({ board, data }: { board: AmmoBoardState; data: AmmoData }) {
  const [picking, setPicking] = useState(false);
  const { armor } = board;
  const pickerId = useId();
  return (
    <Card className="grid gap-x-8 gap-y-3.5 px-4 pb-4 pt-3.5 max-sm:gap-y-3 max-sm:p-3 lg:grid-cols-[minmax(0,1fr)_auto]">
      <Shooting board={board} />
      <div>
        <h2 className={LABEL}>
          At someone wearing<span className="sm:hidden"> armor class</span>
        </h2>
        <Segmented
          tone="tint"
          label="At someone wearing"
          options={CLASS_OPTIONS}
          value={ARMOR_CLASSES.find((c) => c === board.armorClass) ?? null}
          onChange={(cls) => {
            if (cls === 0) setPicking(false);
            board.setArmorClass(cls);
          }}
        />
      </div>
      <div className="col-span-full flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--color-border)] pt-3 text-13 text-[var(--color-foreground-2)]">
        <p>{armorText(armor, data)}</p>
        {armor !== null && (
          <>
            <button
              type="button"
              aria-expanded={picking}
              aria-controls={pickerId}
              onClick={() => setPicking(!picking)}
              className={cn(
                "min-h-7 rounded-[var(--radius)] font-semibold text-[var(--color-primary-text)] hover:underline max-lg:min-h-11",
                focusRing,
              )}
            >
              {picking ? "Done" : "Change armor"}
            </button>
            <div className="ml-auto flex items-center gap-2.5">
              <span aria-hidden>Armor condition</span>
              <Segmented
                tone="tint"
                label="Armor condition"
                options={CONDITIONS}
                value={board.condition}
                onChange={board.setCondition}
                className="max-lg:w-[170px]"
              />
            </div>
            <div id={pickerId} hidden={!picking} className="w-full">
              {picking && <ArmorPicker armor={armor} data={data} onChange={board.setArmor} />}
            </div>
          </>
        )}
      </div>
    </Card>
  );
}

/** The player's guns, and every other caliber. */
function Shooting({ board }: { board: AmmoBoardState }) {
  const title = useId();
  const { chips, caliber, calibers, isOwnCaliber, activeGun } = board;
  // A search shows every caliber, so any of them can be picked to end it.
  const isUnpicked = isOwnCaliber || board.query !== "";
  const label = chips.length > 0 ? "Shooting" : "Caliber";
  return (
    <div role="group" aria-labelledby={title} className="min-w-0">
      <h2 id={title} className={LABEL}>
        {label}
      </h2>
      <div className="flex flex-wrap items-center gap-2 max-sm:grid max-sm:grid-cols-2">
        {chips.map((chip) => {
          const on = chip.gunId === activeGun;
          return (
            <button
              key={chip.gunId}
              type="button"
              aria-pressed={on}
              title={chip.name}
              onClick={() => board.pickCaliber(chip.caliber, chip.gunId)}
              className={cn(
                // Three to a row, or two where the armor beside them leaves no room for three.
                "sm:max-w-[calc((100%-16px)/3)] lg:max-w-[calc((100%-8px)/2)] xl:max-w-[min(280px,calc((100%-16px)/3))]",
                "flex h-11 min-w-0 items-baseline gap-[7px] whitespace-nowrap rounded-[var(--radius)] border px-3.5 text-left text-13 leading-[42px] max-sm:block max-sm:h-12 max-sm:px-2.5 max-sm:py-[5px] max-sm:leading-tight",
                on
                  ? "border-[var(--color-primary)] bg-[var(--color-selected)]"
                  : "border-[var(--color-border-strong)] hover:border-[var(--color-primary)]",
                focusRing,
              )}
            >
              <span className="min-w-0 truncate font-semibold max-sm:block">{chip.name}</span>{" "}
              <span
                className={cn(
                  "text-12 max-sm:block max-sm:truncate",
                  on ? "text-[var(--color-primary-text)]" : "text-[var(--color-muted-foreground)]",
                )}
              >
                {caliberName(chip.caliber)}
              </span>
            </button>
          );
        })}
        <select
          aria-label="Caliber"
          value={isUnpicked ? "" : caliber}
          onChange={(e) => {
            if (e.target.value !== "") board.pickCaliber(e.target.value);
          }}
          className={cn(
            SELECT,
            "max-sm:h-12 max-sm:w-full",
            chips.length > 0 && chips.length % 2 === 0 && "max-sm:col-span-2",
          )}
        >
          {isUnpicked && (
            <option value="">{chips.length > 0 ? "Another caliber" : "Pick a caliber"}</option>
          )}
          <option value={ALL_CALIBERS}>All calibers</option>
          {calibers.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
