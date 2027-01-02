import type { HideoutCraft } from "@tarkov/data";
import { listed, plural, quoted } from "../text/words.js";
import { stationName, traderName } from "./book.js";
import { craftState, craftSum, wantedFor, type CraftPart, type CraftSum } from "./crafts.js";
import { itemName, type HideoutView } from "./needs.js";
import { levelOf } from "./player.js";
import { craftName } from "./rows.js";
import { whereToGet } from "./where.js";
import { duration, rub, times } from "./words.js";

export interface SumLine {
  readonly text: string;
  readonly amount: string;
  readonly tone: "plain" | "profit" | "loss" | "quiet";
}

export interface CraftDetails {
  /** "Bundle of wires ×8". */
  readonly name: string;
  /** "Workbench level 1, 1 h 58 min". */
  readonly about: string;
  /** What keeps it from being started, or "". */
  readonly locked: string;
  /** "You still need 5 for Illumination 3.", or "". */
  readonly wanted: string;
  readonly parts: readonly {
    readonly item: string;
    readonly name: string;
    readonly note: string;
    readonly cost: string;
  }[];
  readonly sum: readonly SumLine[];
  /** A warning about the price, or "". */
  readonly few: string;
}

/** Fewer listings than this, and the cheapest may be gone before anything is sold. */
const FEW_OFFERS = 5;

function lockedText(view: HideoutView, craft: HideoutCraft): string {
  const level = levelOf(view, craft.station);
  const quest = craft.quest ?? "";
  switch (craftState(view, craft)) {
    case "ready":
      return "";
    case "level":
      return `Your ${stationName(view.book, craft.station)} is ${level === 0 ? "not built" : `level ${level}`}.`;
    case "questItem":
      return "Needs a quest item.";
    case "quest":
      return `Finish the quest ${quoted(view.book.data.quests[quest] ?? quest)} first.`;
  }
}

function partOf(view: HideoutView, { part, purchase: found }: CraftPart) {
  const { item, count, tool } = part;
  const isPriced = found.state === "priced";
  const note = () => {
    if (tool) return "You get it back";
    if (!isPriced) return whereToGet(view, item);
    return [found.seller, ...(count !== 1 ? [`${rub(found.priceRUB)} each`] : [])].join(", ");
  };
  return {
    item,
    name: itemName(view, item) + times(count),
    note: note(),
    cost: isPriced && !tool ? rub(found.priceRUB * count) : "",
  };
}

function noProfitText(
  view: HideoutView,
  { unbuyable, unpriced, lacksFleaPrice }: CraftSum,
): string {
  if (view.prices === null) return "No prices right now, so there’s no profit to show";
  if (unbuyable.length > 0) return "You can’t buy all the parts, so there’s no profit to show";
  if (unpriced.length === 0) {
    return lacksFleaPrice ? "No flea price, so there’s no profit to show" : "It can’t be sold";
  }
  const names = unpriced.map(({ part }) => itemName(view, part.item));
  return `No price for ${listed(names, 2)}, so there’s no profit to show`;
}

function sumLines(view: HideoutView, craft: HideoutCraft, sum: CraftSum): SumLine[] {
  const { sale, profitRUB, costRUB } = sum;
  if (sale === null || profitRUB === null) {
    return [{ text: noProfitText(view, sum), amount: "", tone: "quiet" }];
  }
  const isProfit = Math.round(profitRUB) >= 0;
  const buyer = sale.trader === null ? "on the flea" : `to ${traderName(view.book, sale.trader)}`;
  return [
    { text: "Parts", amount: rub(-costRUB), tone: "plain" },
    { text: `Sells ${buyer}`, amount: rub(sale.priceRUB), tone: "plain" },
    ...(sale.trader === null
      ? [{ text: "Flea fee", amount: rub(-sale.feeRUB), tone: "plain" as const }]
      : []),
    {
      text: isProfit ? "Profit" : "Loss",
      amount: rub(profitRUB),
      tone: isProfit ? "profit" : "loss",
    },
    ...(craft.seconds > 0
      ? [
          {
            text: "Per hour",
            amount: rub((profitRUB / craft.seconds) * 3_600),
            tone: "quiet" as const,
          },
        ]
      : []),
  ];
}

/** What to know of the price it sells at, or "". */
function saleWarning(view: HideoutView, { makes }: HideoutCraft, sum: CraftSum): string {
  const { sale, lacksFleaPrice, profitRUB } = sum;
  if (lacksFleaPrice && sale?.trader && profitRUB !== null) {
    return `No flea price, so this is what ${traderName(view.book, sale.trader)} pays.`;
  }
  const offers = view.prices?.items[makes.item]?.[2] ?? null;
  if (sale?.trader !== null || offers === null || offers >= FEW_OFFERS) return "";
  return `Only ${plural(offers, "offer")} on the flea when this was checked, so the price may not hold.`;
}

/** Everything the page says about one craft. */
export function craftDetails(view: HideoutView, craft: HideoutCraft): CraftDetails {
  const { station, level, seconds, makes } = craft;
  const sum = craftSum(view, craft);
  const wanted = wantedFor(view, makes.item);
  return {
    name: craftName(view, craft),
    about: `${stationName(view.book, station)} level ${level}, ${duration(seconds)}`,
    locked: lockedText(view, craft),
    wanted: wanted === "" ? "" : `You still need ${wanted}.`,
    parts: sum.parts.map((part) => partOf(view, part)),
    sum: sumLines(view, craft, sum),
    few: saleWarning(view, craft, sum),
  };
}
