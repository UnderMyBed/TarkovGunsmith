import type { BuildPrice, PricedPreset } from "@tarkov/data";

/** The total a build price can be compared by: known only when every price on it is. */
export function totalOf(price: BuildPrice | null): number | null {
  return price?.status === "priced" ? price.totalRUB : null;
}

const RUB = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** `₽82,984`. */
export function formatRub(value: number): string {
  return `₽${RUB.format(value)}`;
}

/** Where live prices stand, for the line that says how old they are. */
export type PricesStatus =
  | { readonly state: "loading" }
  | { readonly state: "ready"; readonly asOf: string }
  | { readonly state: "error"; readonly message: string };

/** {@link PricesStatus} from the `useLivePrices` query. A table in hand wins over a failed refresh. */
export function pricesStatus(query: {
  readonly data?: { readonly asOf: string } | undefined;
  readonly error: Error | null;
}): PricesStatus {
  if (query.data !== undefined) return { state: "ready", asOf: query.data.asOf };
  if (query.error !== null) return { state: "error", message: query.error.message };
  return { state: "loading" };
}

/**
 * Item id → how many of it the preset `price` buys the weapon as comes with; empty for the
 * receiver, or a build with no path.
 */
export function coversOf(
  price: BuildPrice | null,
  presets: readonly PricedPreset[],
): ReadonlyMap<string, number> {
  const covers = new Map<string, number>();
  if (price === null || price.status === "unobtainable" || price.presetId === null) return covers;
  const preset = presets.find((p) => p.id === price.presetId);
  for (const id of Object.values(preset?.attachments ?? {}))
    covers.set(id, (covers.get(id) ?? 0) + 1);
  return covers;
}
