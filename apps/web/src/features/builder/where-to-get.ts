const TRADER_LABELS: Readonly<Record<string, string>> = {
  prapor: "Prapor",
  therapist: "Therapist",
  fence: "Fence",
  skier: "Skier",
  peacekeeper: "Peacekeeper",
  mechanic: "Mechanic",
  ragman: "Ragman",
  jaeger: "Jaeger",
  ref: "Ref",
  lightkeeper: "Lightkeeper",
  "btr-driver": "BTR Driver",
};

/** A trader's display name from upstream's `normalizedName`: "peacekeeper" → "Peacekeeper". */
export function traderLabel(normalizedName: string): string {
  return (
    TRADER_LABELS[normalizedName] ??
    normalizedName
      .split("-")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ")
  );
}
