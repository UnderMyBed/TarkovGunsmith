import {
  isProfileTrader,
  traderOfferGate,
  type AmmoRound,
  type AmmoSource,
  type PriceGate,
  type TraderOfferGate,
} from "@tarkov/data";
import { traderLabel } from "../builder/where-to-get.js";

/**
 * One way to get a round, and where the player stands: `open`, `level` or `quest` when that is
 * what it waits on, `untracked` from a trader a profile has no level for, or `craft`, which a
 * profile says nothing about.
 */
export interface SourceAccess {
  readonly source: AmmoSource;
  readonly state: TraderOfferGate["state"] | "craft";
  /** Loyalty levels the player is missing; 0 unless `state` is `level`. */
  readonly levelsShort: number;
}

/** What the table says about getting a round. */
export interface RoundAccess {
  /** `other` is only from a trader a profile has no level for. */
  readonly status: "buyable" | "locked" | "craft" | "other" | "raid";
  readonly text: string;
  /** The source `text` and the price are about; `null` when it is only found in raid. */
  readonly source: AmmoSource | null;
  readonly priceRUB: number | null;
  /** Loyalty levels away; 0 unless a level is what a `locked` round waits on. */
  readonly levelsShort: number;
}

const KIND_ORDER = { cash: 0, barter: 1, craft: 2 } as const;

/** Lowest first, and a price not known last. */
export function byPrice(a: number | null, b: number | null): number {
  return (a ?? Number.MAX_VALUE) - (b ?? Number.MAX_VALUE);
}

/** Code-unit order: the same in every browser. */
export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Cheapest, then lowest level, then by seller and what it takes, so file order never decides. */
function bySource(a: AmmoSource, b: AmmoSource): number {
  return (
    byPrice(a.priceRUB, b.priceRUB) ||
    a.level - b.level ||
    compareText(a.seller, b.seller) ||
    compareText(a.needs ?? "", b.needs ?? "") ||
    compareText(a.quest?.name ?? "", b.quest?.name ?? "")
  );
}

/** The same order between the sources two rounds are shown with. */
export function byAccess(a: RoundAccess, b: RoundAccess): number {
  if (a.source === null || b.source === null) {
    return Number(a.source === null) - Number(b.source === null);
  }
  return bySource(a.source, b.source);
}

function sourceAccess(source: AmmoSource, gate: PriceGate): SourceAccess {
  const at = (state: SourceAccess["state"], levelsShort = 0) => ({ source, state, levelsShort });
  if (source.kind === "craft") return at("craft");
  // With no profile the gate would open every trader, and Ref and Fence are never counted.
  if (!isProfileTrader({ normalizedName: source.seller })) return at("untracked");
  const access = traderOfferGate(
    {
      traderNormalizedName: source.seller,
      minLevel: source.level,
      quest: source.quest?.normalizedName ?? null,
    },
    gate,
  );
  return at(access.state, access.state === "level" ? access.shortBy : 0);
}

/** Every way to get a round, for its details: cash, then trades, then crafts, lowest level first. */
export function roundSources(round: AmmoRound, gate: PriceGate): SourceAccess[] {
  return round.sources
    .map((source) => sourceAccess(source, gate))
    .sort(
      ({ source: a }, { source: b }) =>
        KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.level - b.level || bySource(a, b),
    );
}

/**
 * The one way to get a round that the table shows: cash, then a trade, that the player can take
 * now, then the same of what is locked. Among locked offers it is the one fewest levels away.
 */
export function roundAccess(round: AmmoRound, gate: PriceGate): RoundAccess {
  const all = roundSources(round, gate);
  const first = (
    kind: AmmoSource["kind"],
    ...states: SourceAccess["state"][]
  ): SourceAccess | undefined =>
    all
      .filter((s) => s.source.kind === kind && states.includes(s.state))
      .sort((a, b) => a.levelsShort - b.levelsShort || bySource(a.source, b.source))[0];
  const show = (
    status: RoundAccess["status"],
    { source, levelsShort }: SourceAccess,
    text: string,
  ): RoundAccess => ({
    status,
    text,
    source,
    priceRUB: source.priceRUB,
    levelsShort,
  });

  const cash = first("cash", "open");
  if (cash) return show("buyable", cash, offerText(cash.source));
  const trade = first("barter", "open");
  if (trade) return show("buyable", trade, offerText(trade.source));
  const lockedCash = first("cash", "level", "quest");
  if (lockedCash) return show("locked", lockedCash, lockedText(lockedCash));
  const lockedTrade = first("barter", "level", "quest");
  if (lockedTrade) return show("locked", lockedTrade, lockedText(lockedTrade));
  const craft = first("craft", "craft");
  if (craft) return show("craft", craft, `Craft, ${craft.source.seller} ${craft.source.level}`);
  const other = first("cash", "untracked") ?? first("barter", "untracked");
  if (other) return show("other", other, offerText(other.source));
  return {
    status: "raid",
    text: "Only found in raid",
    source: null,
    priceRUB: null,
    levelsShort: 0,
  };
}

/** The quest a source comes after, by name; `null` with none, or one the profile has done. */
export function questToDo({ quest }: AmmoSource, gate: PriceGate): string | null {
  if (quest === null) return null;
  const done = gate?.mode === "advanced" && gate.completedQuests?.includes(quest.normalizedName);
  return done ? null : quest.name;
}

/** Whether a round's text leaves out that its source comes after a quest. */
export function needsQuestToo({ source, text }: RoundAccess, gate: PriceGate): boolean {
  const quest = source && questToDo(source, gate);
  return quest !== null && !text.includes(quest);
}

/** "Peacekeeper LL2", or "Prapor LL2 trade". */
function offerText({ kind, seller, level }: AmmoSource): string {
  return `${traderLabel(seller)} LL${level}${kind === "barter" ? " trade" : ""}`;
}

function lockedText({ source, state }: SourceAccess): string {
  const needs =
    state === "quest" && source.quest !== null
      ? `the quest “${source.quest.name}”`
      : `${traderLabel(source.seller)} LL${source.level}`;
  return `Needs ${needs}${source.kind === "barter" ? ", trade" : ""}`;
}
