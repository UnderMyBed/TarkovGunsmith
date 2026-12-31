import type { WeaponSpec } from "@tarkov/ballistics";
import type { PricesStatus } from "../build-price.js";
import { formatRub } from "../build-price.js";
import type { Direction } from "../delta.js";
import { ergonomicsFloorNote, shownErgonomics } from "../ergonomics.js";
import { oneDecimal } from "../figures.js";
import type { BenchPrice } from "./bench-price.js";
import { cannot, type Buyer } from "./where-to-buy.js";

export interface BenchStat {
  readonly label: string;
  readonly value: string;
  /** How it compares with the gun's default preset, or what the figure leaves out. */
  readonly note: string;
  readonly direction: Direction;
  /** What the figure hides, on hover. */
  readonly title?: string | undefined;
}

const two = (value: number) => value.toFixed(2);

/** How `now` compares with the default preset's `was`: "14.2 better", "Same as stock". */
export function against(
  now: number,
  was: number | undefined,
  lowerIsBetter: boolean,
  format: (value: number) => string,
): Pick<BenchStat, "note" | "direction"> {
  if (was === undefined) return { note: "", direction: null };
  const delta = now - was;
  if (Math.abs(delta) < 0.005 || Number(format(Math.abs(delta))) === 0) {
    return { note: "Same as stock", direction: null };
  }
  const better = lowerIsBetter ? delta < 0 : delta > 0;
  return {
    note: `${format(Math.abs(delta))} ${better ? "better" : "worse"}`,
    direction: better ? "better" : "worse",
  };
}

/** The six measured stats of the strip, against `stock`: the gun's default preset. */
export function benchStats(
  spec: WeaponSpec,
  stock: WeaponSpec | null,
  /** The gun has a barrel slot and nothing in it, so it has no accuracy to show. */
  missingBarrel: boolean,
): BenchStat[] {
  const ergonomics = shownErgonomics(spec.ergonomics);
  return [
    {
      label: "Ergonomics",
      value: oneDecimal(ergonomics),
      title: ergonomicsFloorNote(spec.ergonomics),
      ...against(
        ergonomics,
        stock ? shownErgonomics(stock.ergonomics) : undefined,
        false,
        oneDecimal,
      ),
    },
    {
      label: "Vert. recoil",
      value: oneDecimal(spec.verticalRecoil),
      ...against(spec.verticalRecoil, stock?.verticalRecoil, true, oneDecimal),
    },
    {
      label: "Horiz. recoil",
      value: oneDecimal(spec.horizontalRecoil),
      ...against(spec.horizontalRecoil, stock?.horizontalRecoil, true, oneDecimal),
    },
    missingBarrel
      ? { label: "Accuracy, MOA", value: "None", note: "Needs a barrel", direction: "worse" }
      : {
          label: "Accuracy, MOA",
          value: two(spec.accuracy),
          ...against(spec.accuracy, stock?.accuracy, true, two),
        },
    {
      label: "Weight, kg",
      value: two(spec.weight),
      ...against(spec.weight, stock?.weight, true, two),
    },
    {
      label: "Sight range, m",
      value: String(spec.sightingRange),
      note:
        stock === null
          ? ""
          : stock.sightingRange === spec.sightingRange
            ? "Same as stock"
            : `Stock ${stock.sightingRange}`,
      direction: null,
    },
  ];
}

/** The strip's price, and what it leaves out. */
export function priceStat(
  bench: BenchPrice | null,
  prices: PricesStatus,
  parts: number,
  nameOf: (itemId: string) => string,
  who: Buyer = "you",
): BenchStat {
  const label = "Price";
  if (prices.state !== "ready" || bench === null) {
    const note = prices.state === "error" ? "Prices didn't load" : "Waiting for prices";
    return { label, value: "—", note, direction: null };
  }
  const { price, leftOut } = bench;
  if (price.status === "unobtainable") {
    return {
      label,
      value: "—",
      note: `${cannot(who)} buy this gun${who === "you" ? " yet" : ""}`,
      direction: "worse",
    };
  }
  const known = price.status === "priced";
  const value = known ? formatRub(price.totalRUB) : `${formatRub(price.knownRUB)}+`;
  const out = [...leftOut, ...(known ? [] : price.unpriced)];
  if (out.length > 0) {
    const missing = out.length === 1 ? `No ${nameOf(out[0]!)}` : `Leaves out ${out.length} parts`;
    return { label, value, note: missing, direction: "worse" };
  }
  return { label, value, note: `${parts} ${parts === 1 ? "part" : "parts"}`, direction: null };
}
