import { memo, useId, useMemo, useState } from "react";
import type { PriceGate, WeaponClass, WeaponListItem } from "@tarkov/data";
import { Button, Input, cn, focusRing } from "@tarkov/ui";
import { useQuestName } from "../builder/quest-names.js";
import { caliberName } from "./calibers.js";
import { gunCard, type GameData } from "./build-figures.js";
import { GunPicture } from "./gun-picture.js";
import { byName, GUN_CLASSES, searchGuns } from "./gun-search.js";

/** Cards shown before "Show the other N": three rows on a wide screen. */
const FIRST_SHOWN = 18;

/** Every gun, by kind or by search. Picking one starts a build of it. */
export function GunPicker({
  game,
  gate,
  guns,
  onPick,
}: {
  game: GameData;
  gate: PriceGate;
  guns: readonly WeaponListItem[];
  onPick: (weapon: WeaponListItem) => void;
}) {
  const headingId = useId();
  const kinds = GUN_CLASSES.filter(({ id }) => guns.some((g) => g.class === id));
  const [picked, setPicked] = useState<WeaponClass | "all" | null>(null);
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);
  const kind = picked ?? kinds[0]?.id ?? "all";
  const searching = search.trim() !== "";

  const sorted = useMemo(() => [...guns].sort(byName), [guns]);
  const found = searching
    ? searchGuns(sorted, search)
    : sorted.filter((g) => kind === "all" || g.class === kind);
  const shown = showAll ? found : found.slice(0, FIRST_SHOWN);
  const label = kinds
    .find((k) => k.id === kind)
    ?.label.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
  const count = searching
    ? found.length === 0
      ? `No gun matches “${search.trim()}”`
      : `${found.length} ${found.length === 1 ? "gun matches" : "guns match"} “${search.trim()}”`
    : `${found.length} ${label === undefined ? "guns" : label}`;

  return (
    <section aria-labelledby={headingId} className="mt-4 flex flex-col gap-3.5">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <h2 id={headingId} className="text-22 font-bold leading-tight">
            Start a new one
          </h2>
          <p role="status" className="mt-1 text-sm text-[var(--color-muted-foreground)]">
            {count}
          </p>
        </div>
        <Input
          type="search"
          aria-label="Search guns or calibers"
          placeholder="Search guns or calibers"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setShowAll(false);
          }}
          className="h-11 w-full sm:w-[340px]"
        />
      </div>
      <div role="group" aria-label="Kind of gun" className="flex flex-wrap gap-1.5">
        {[...kinds, { id: "all" as const, label: "All" }].map(({ id, label }) => {
          // A search looks through every gun, so while there is one the filter is All.
          const on = searching ? id === "all" : id === kind;
          return (
            <Button
              key={id}
              variant="secondary"
              aria-pressed={on}
              onClick={() => {
                setPicked(id);
                setSearch("");
                setShowAll(false);
              }}
              className={cn(
                "h-11 px-3 text-13 sm:h-9",
                on && "border-[var(--color-primary)] bg-[var(--color-selected)]",
              )}
            >
              {label}
            </Button>
          );
        })}
      </div>
      {shown.length > 0 && (
        <ul
          aria-label="Guns"
          className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6"
        >
          {shown.map((weapon) => (
            <GunCard key={weapon.id} game={game} gate={gate} weapon={weapon} onPick={onPick} />
          ))}
        </ul>
      )}
      {shown.length < found.length && (
        <Button variant="secondary" className="h-11 w-full" onClick={() => setShowAll(true)}>
          Show the other {found.length - shown.length}
        </Button>
      )}
    </section>
  );
}

const GunCard = memo(function GunCard({
  game,
  gate,
  weapon,
  onPick,
}: {
  game: GameData;
  gate: PriceGate;
  weapon: WeaponListItem;
  onPick: (weapon: WeaponListItem) => void;
}) {
  const questName = useQuestName();
  const { picture, stats, price, needs } = useMemo(
    () => gunCard(game, gate, weapon, questName),
    [game, gate, weapon, questName],
  );
  const cost = needs ?? price ?? (game.prices.state === "ready" ? "No price" : "—");
  return (
    <li>
      <button
        type="button"
        title={weapon.name}
        onClick={() => onPick(weapon)}
        className={cn(
          "flex h-full w-full flex-col overflow-hidden rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-card)] text-left hover:border-[var(--color-primary)]",
          focusRing,
        )}
      >
        <GunPicture picture={picture} weaponId={weapon.id} className="aspect-[2.2] w-full" />
        <span className="flex w-full flex-1 flex-col gap-0.5 px-3 py-2.5 text-13">
          <span className="flex items-baseline justify-between gap-2">
            <span className="min-w-0 break-words text-sm font-semibold">{weapon.shortName}</span>
            <span className="shrink-0 text-[var(--color-muted-foreground)]">
              {caliberName(weapon.properties.caliber)}
            </span>
          </span>
          <span className="text-[var(--color-foreground-2)]">{stats}</span>
          <span className={needs === null ? "font-mono" : "text-[var(--color-worse)]"}>{cost}</span>
        </span>
      </button>
    </li>
  );
});
