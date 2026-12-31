import { useMemo, type ReactNode, type Ref } from "react";
import { useBuilderSnapshot, type BuyForEntry, type ItemAvailability } from "@tarkov/data";
import { Button, cn, focusRing } from "@tarkov/ui";
import type { BenchParts } from "../bench/swap-options.js";
import { listNames } from "../bench/areas.js";
import { PartPicture } from "../bench/part-picture.js";
import { presetName } from "../bench/picture.js";
import { needsLine, sellerLine } from "../bench/where-to-buy.js";
import { formatRub } from "../build-price.js";
import { useQuestName, type QuestName } from "../quest-names.js";
import type { UseBuilderStateResult } from "../useBuilderState.js";
import { traderLabel } from "../where-to-get.js";
import {
  buyPlan,
  tickGun,
  tickRow,
  type BetterWay,
  type BuyPlan,
  type BuyRow,
} from "./buy-plan.js";

export interface BuyPanelProps {
  ref?: Ref<HTMLElement>;
  builder: UseBuilderStateResult;
  bench: BenchParts;
  onEscape: () => void;
}

type Open = Extract<ItemAvailability, { available: true }>;

/** Everything the build needs, by who sells it, to tick off while buying. */
export function BuyPanel({ ref, builder, bench, onEscape }: BuyPanelProps) {
  const { weapon, parts } = bench;
  const { gate, resolved, weaponPresets: presets, bought, setBought, prices } = builder;
  const questName = useQuestName();
  const names = useItemNames(bench);
  const { plan, better } = useMemo(
    () =>
      buyPlan(
        { gate, weapon, parts: (resolved?.placed ?? []).map((p) => p.part), presets },
        bought,
      ),
    [gate, weapon, resolved, presets, bought],
  );
  const pricesIn = prices.state === "ready";

  const asPreset = (id: string | null) => {
    const preset = presets.find((p) => p.id === id);
    return preset === undefined ? null : presetName(preset, weapon.shortName);
  };
  /** "the bare gun", "the 2k17 NY gun", or "the gun" as a preset the data can't name. */
  const gunAs = (id: string | null) => {
    const name = asPreset(id);
    return name === null ? (id === null ? "the bare gun" : "the gun") : `the ${name} gun`;
  };
  const version = asPreset(plan.gun.presetId);
  const tick = (row: BuyRow, on: boolean) => setBought(tickRow(bought, weapon.id, plan, row, on));
  const rowOf = (row: BuyRow) => {
    const { itemId, availability } = row;
    const buyFor = parts.get(itemId)?.buyFor ?? null;
    return (
      <Row
        key={itemId}
        itemId={itemId}
        name={names(itemId)}
        count={row.count}
        have={row.have}
        detail={
          availability.available ? howLine(availability, buyFor, row.count, names, questName) : null
        }
        price={
          availability.available
            ? priceText(availability.priceRUB, row.count - row.have || row.count, pricesIn)
            : needsLine(availability, questName).replace(/^Needs /, "")
        }
        onTick={(on) => tick(row, on)}
      />
    );
  };

  const cannot = plan.rows.filter((r) => !r.availability.available);
  const gunOpen = plan.gun.availability.available ? plan.gun.availability : null;
  const gunBuyFor =
    plan.gun.presetId === null
      ? weapon.buyFor
      : [
          ...(weapon.buyFor ?? []),
          ...(presets.find((p) => p.id === plan.gun.presetId)?.buyFor ?? []),
        ];

  return (
    // Escape is a shortcut over native controls.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <section
      ref={ref}
      aria-label="Buy list"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "Escape") onEscape();
      }}
      className={cn(
        "min-h-0 scroll-mt-20 rounded-[var(--radius-panel)] [scrollbar-width:thin] lg:scroll-mt-4 lg:overflow-y-auto",
        focusRing,
      )}
    >
      <div className="px-[18px] pb-3.5 pt-4">
        <h2 className="text-lg font-semibold leading-snug">
          <span role="status">{headline(plan, bought !== null, prices.state)}</span>
        </h2>
        <p className="mt-1 text-13 text-[var(--color-muted-foreground)]">{countLine(plan)}</p>
        {better !== null && bought !== null && (
          <div className="mt-3 rounded-[var(--radius)] border border-[var(--color-border-strong)] bg-[var(--color-muted)] px-3 py-2.5 text-sm">
            <p>{offerLine(better, gunAs(better.presetId), names)}</p>
            <Button
              variant="secondary"
              className="mt-2 h-11"
              onClick={(e) => {
                // The offer goes away with its button, and the focus with it.
                e.currentTarget.closest<HTMLElement>("section[tabindex]")?.focus();
                setBought({ ...bought, presetId: better.presetId });
              }}
            >
              Switch to it
            </Button>
          </div>
        )}
      </div>
      {cannot.length > 0 && (
        <Group
          heading={cannot.length === 1 ? "You can’t buy this yet" : "You can’t buy these yet"}
          warn
        >
          {cannot.map(rowOf)}
        </Group>
      )}
      <Group
        heading={`Start with ${gunAs(plan.gun.presetId)}${gunOpen === null ? "" : `: ${sellerLine(gunOpen)}`}`}
      >
        <Row
          itemId={plan.gun.presetId ?? weapon.id}
          name={version === null ? weapon.name : `${weapon.shortName} ${version}`}
          count={1}
          have={plan.gun.bought ? 1 : 0}
          detail={gunOpen === null ? null : howLine(gunOpen, gunBuyFor, 1, names, questName)}
          price={
            gunOpen === null
              ? needsLine(
                  plan.gun.availability as Exclude<ItemAvailability, Open>,
                  questName,
                ).replace(/^Needs /, "")
              : priceText(gunOpen.priceRUB, 1, pricesIn)
          }
          onTick={(on) => setBought(tickGun(bought, weapon.id, plan, on))}
        />
        {plan.included.map(({ itemId, count }) => (
          <Row
            key={itemId}
            itemId={itemId}
            name={names(itemId)}
            count={count}
            have={0}
            detail={null}
            price="Included"
            onTick={null}
          />
        ))}
      </Group>
      {sellers(plan.rows).map(({ key, rows }) => (
        <Group key={key} heading={key} total={pricesIn ? leftIn(rows) : null}>
          {rows.map(rowOf)}
        </Group>
      ))}
    </section>
  );
}

/** Any item's name: a part's, the gun's, or something a barter asks for. */
function useItemNames(bench: BenchParts): (itemId: string) => string {
  const snapshot = useBuilderSnapshot().data;
  return useMemo(() => {
    const guns = new Map(snapshot?.weapons.map((w) => [w.id, w.name]));
    return (id) =>
      bench.parts.get(id)?.name ?? guns.get(id) ?? snapshot?.ingredientNames[id] ?? "something";
  }, [snapshot, bench]);
}

function headline(plan: BuyPlan, started: boolean, prices: "loading" | "ready" | "error"): string {
  const { blocked, unpriced } = plan;
  const gone = plan.gun.bought && plan.rows.every((r) => r.have === r.count);
  if (gone) return "You have everything for this build";
  if (!plan.gun.bought && !plan.gun.availability.available) return "You can’t buy this gun yet";
  if (prices === "loading") return "Waiting for prices";
  if (prices === "error") return "Prices didn’t load";
  const cost = `${formatRub(plan.leftRUB)}${started ? " left to spend" : ""}`;
  const missing = [
    ...(blocked.length === 0 ? [] : [`${countOf(blocked.length)} you can’t get yet`]),
    ...(unpriced.length === 0 ? [] : [`${countOf(unpriced.length)} with no known price`]),
  ];
  return missing.length === 0 ? cost : `${cost}, plus ${listNames(missing)}`;
}

const countOf = (n: number) => (n === 1 ? "one part" : `${n} parts`);

/** Why another way of buying the gun is worth switching to, and what it does to the cost. */
function offerLine(
  { gets, savesRUB }: BetterWay,
  gun: string,
  names: (itemId: string) => string,
): string {
  if (gets.length === 0) return `Buying ${gun} instead now saves ${formatRub(savesRUB ?? 0)}.`;
  const cost =
    savesRUB === null || savesRUB === 0
      ? ""
      : savesRUB > 0
        ? `, and saves ${formatRub(savesRUB)}`
        : `, for ${formatRub(-savesRUB)} more`;
  const what =
    gets.length > 2
      ? `${gets.length} parts you can’t buy alone yet`
      : `the ${listNames(gets.map(names))}, which you can’t buy alone yet`;
  return `Buying ${gun} instead gets you ${what}${cost}.`;
}

function countLine(plan: BuyPlan): string {
  const sum = (list: readonly { count: number }[]) => list.reduce((n, r) => n + r.count, 0);
  const all = sum(plan.rows);
  const toBuy = sum(plan.rows.filter((r) => r.availability.available));
  const have = plan.rows.reduce((n, r) => n + r.have, 0);
  const comes = sum(plan.included);
  const parts = (n: number) => `${n} ${n === 1 ? "part" : "parts"}`;
  return [
    have > 0 || (all === 0 && plan.gun.bought)
      ? all === 0
        ? "Every part came with the gun."
        : `${have} of ${parts(all)} bought.`
      : toBuy === 0
        ? all === 0
          ? "Nothing to buy but the gun."
          : "Nothing else you can buy yet."
        : `${parts(toBuy)} to buy.`,
    ...(comes === 0 ? [] : [`${comes} ${comes === 1 ? "comes" : "come"} with the gun.`]),
    ...(have > 0 || plan.gun.bought ? [] : ["Tick them off as you go."]),
  ].join(" ");
}

function priceText(priceRUB: number | null, count: number, pricesIn: boolean): string {
  if (priceRUB !== null) return formatRub(priceRUB * count);
  return pricesIn ? "No price" : "—";
}

/** What a barter asks for, and the quest a basic profile is taken to have done. */
function howLine(
  a: Open,
  buyFor: readonly BuyForEntry[] | null,
  copies: number,
  names: (itemId: string) => string,
  questName: QuestName,
): string | null {
  const lines: string[] = [];
  if (a.kind === "barter") {
    const vendor = buyFor
      ?.map((o) => o.vendor)
      .find((v) => v.__typename === "TraderBarter" && v.barterId === a.barterId);
    if (vendor?.__typename === "TraderBarter") {
      const items = vendor.requiredItems.map((r) => {
        // Dogtags count only from a player of at least this level.
        const level = r.attributes["minLevel"];
        const least = typeof level === "number" ? ` (level ${level} or higher)` : "";
        return `${r.count} × ${names(r.itemId)}${least}`;
      });
      const each = copies > 1 && vendor.offeredCount === 1 ? " for each" : "";
      const gives = vendor.offeredCount > 1 ? ` for ${vendor.offeredCount}` : "";
      lines.push(`Trade ${listNames(items)}${each}${gives}`);
    }
  }
  if (a.kind !== "flea" && a.assumedQuest !== null) {
    lines.push(`After the quest ${questName(a.assumedQuest) ?? "that opens it"}`);
  }
  return lines.length === 0 ? null : lines.join(". ");
}

/** What the player can buy, by seller: traders by name and level, then the flea market. */
function sellers(rows: readonly BuyRow[]): { key: string; rows: BuyRow[] }[] {
  const groups = new Map<string, BuyRow[]>();
  for (const row of rows) {
    const a = row.availability;
    if (!a.available) continue;
    const key =
      a.kind === "flea" ? "Flea market" : `${traderLabel(a.traderNormalizedName)} LL${a.minLevel}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const last = (key: string) => Number(key === "Flea market");
  return [...groups]
    .sort(([a], [b]) => last(a) - last(b) || a.localeCompare(b, "en"))
    .map(([key, own]) => ({ key, rows: own }));
}

/** What is left to spend at one seller. */
function leftIn(rows: readonly BuyRow[]): string {
  const left = rows.filter((r) => r.have < r.count);
  if (left.length === 0) return "Bought";
  let total = 0;
  for (const { availability, count, have } of left) {
    if (!availability.available || availability.priceRUB === null) return "";
    total += availability.priceRUB * (count - have);
  }
  return formatRub(total);
}

function Group({
  heading,
  total = null,
  warn = false,
  children,
}: {
  heading: string;
  total?: string | null;
  warn?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={heading}
      className="border-t border-[var(--color-border)] px-[18px] pb-2 pt-3.5"
    >
      <div className="flex items-baseline justify-between gap-4">
        <h3 className={cn("text-15 font-semibold", warn && "text-[var(--color-worse)]")}>
          {heading}
        </h3>
        {total !== null && <span className="shrink-0 font-mono text-13">{total}</span>}
      </div>
      <ul className="mt-1.5">{children}</ul>
    </section>
  );
}

/** One line; `onTick` is `null` for a part that comes with the gun, which has nothing to tick. */
function Row({
  itemId,
  name,
  count,
  have,
  detail,
  price,
  onTick,
}: {
  itemId: string;
  name: string;
  count: number;
  have: number;
  detail: string | null;
  price: string;
  onTick: ((on: boolean) => void) | null;
}) {
  const done = have === count;
  const line = (
    <>
      <PartPicture itemId={itemId} className="h-10 w-10 bg-[var(--color-bench)] p-0.5" />
      <span className="min-w-0 flex-1 text-sm leading-snug">
        <span className={cn(done && "line-through")}>
          {count > 1 && `${count} × `}
          {name}
        </span>
        {detail !== null && (
          <span className="block text-13 text-[var(--color-muted-foreground)]">{detail}</span>
        )}
        {have > 0 && !done && (
          <span className="block text-13 text-[var(--color-muted-foreground)]">
            You have {have} of {count}
          </span>
        )}
      </span>
      <span className="max-w-[40%] shrink-0 text-right font-mono text-13">{price}</span>
    </>
  );
  const look = cn(
    "flex min-h-[46px] items-center gap-2.5 py-1",
    done && "text-[var(--color-muted-foreground)]",
  );
  return (
    <li>
      {onTick === null ? (
        <div className={cn(look, "pl-[30px]")}>{line}</div>
      ) : (
        <label className={cn(look, "cursor-pointer")}>
          <input
            type="checkbox"
            checked={done}
            onChange={(e) => onTick(e.target.checked)}
            className={cn("h-5 w-5 shrink-0 accent-[var(--color-primary)]", focusRing)}
          />
          {line}
        </label>
      )}
    </li>
  );
}
