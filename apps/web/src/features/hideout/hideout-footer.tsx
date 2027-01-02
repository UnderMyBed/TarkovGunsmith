import type { PriceGate } from "@tarkov/data";
import type { PricesStatus } from "../builder/build-price.js";
import { PricesLine } from "../builder/prices-line.js";
import { dataDate } from "../nav/data-date.js";

/** Where prices come from, for this player. */
function sourceText(gate: PriceGate): string {
  if (gate === null) return "Prices are the cheapest flea listing or trader.";
  return gate.flea
    ? "Prices are the cheapest flea listing, or a trader you have open."
    : "Prices are the cheapest trader you have open.";
}

/** What the prices are, and how old everything is. */
export const HideoutFooter = ({
  gate,
  prices,
  lacksQuests,
  dataAsOf,
}: {
  gate: PriceGate;
  prices: PricesStatus;
  lacksQuests: boolean;
  dataAsOf: string;
}) => (
  <footer className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-[12.5px] text-[var(--color-muted-foreground)]">
    <div>
      <p>{sourceText(gate)}</p>
      {lacksQuests && (
        <p>Your quests didn’t load, so the items they need are left out. Reload to try again.</p>
      )}
    </div>
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      <PricesLine prices={prices} />
      <p>Data from tarkov.dev, {dataDate(dataAsOf)}.</p>
    </div>
  </footer>
);
