/** What players call the calibers whose upstream id says little. */
const NAMES: Readonly<Record<string, string>> = {
  "1143x23ACP": ".45 ACP",
  "127x33": ".50 AE",
  "127x55": "12.7x55",
  "127x99": ".50 BMG",
  "12g": "12 gauge",
  "20g": "20 gauge",
  "20x1mm": "20x1",
  "366TKM": ".366 TKM",
  "40mmRU": "40 mm VOG",
  "40x46": "40x46 grenades",
  "46x30": "4.6x30",
  "545x39": "5.45x39",
  "556x45NATO": "5.56x45",
  "57x28": "5.7x28",
  "58x42": "5.8x42",
  "68x51": "6.8x51",
  "725": "72.5 mm",
  "762x25TT": "7.62x25",
  "762x35": ".300 Blackout",
  "762x39": "7.62x39",
  "762x51": "7.62x51",
  "762x54R": "7.62x54R",
  "784x49": ".308 ME",
  "86x70": ".338 LM",
  "93x64": "9.3x64",
  "9x18PM": "9x18",
  "9x18PMM": "9x18",
  "9x19PARA": "9x19",
  "9x33R": ".357 Magnum",
};

/** "5.56x45" for upstream's "Caliber556x45NATO". One not named here keeps upstream's digits. */
export function caliberName(caliber: string): string {
  const id = caliber.replace(/^Caliber/, "");
  return NAMES[id] ?? id;
}
