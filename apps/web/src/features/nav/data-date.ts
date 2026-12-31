const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** "30 Dec 2026", for the line that says how old the game data is: as `PricesLine` writes dates. */
export function dataDate(asOf: string): string {
  return DATE.format(new Date(asOf));
}
