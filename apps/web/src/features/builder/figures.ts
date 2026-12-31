import type { Direction } from "./delta.js";

/** A signed percent as upstream reports it: "+16%", "−10.3%", "0%". */
export function signedPercent(percent: number): string {
  const rounded = Number(percent.toFixed(1));
  if (rounded === 0) return "0%";
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded)}%`;
}

/** To one decimal, dropping a trailing ".0" (119, not 119.0). */
export function oneDecimal(value: number): string {
  return String(Number(value.toFixed(1)));
}

/**
 * A signed difference with a real minus sign, to `decimals` places: "+2.10", "−48". `trim` drops
 * trailing zeros, for figures shown that way ("+7", "+0.5"). Blank under half the last place, so
 * a rounded "+0" never shows.
 */
export function formatDelta(delta: number, decimals: number, trim = false): string {
  if (Math.abs(delta) < 0.5 * 10 ** -decimals) return "";
  const fixed = Math.abs(delta).toFixed(decimals);
  const magnitude = trim ? String(Number(fixed)) : fixed;
  return `${delta > 0 ? "+" : "−"}${magnitude}`;
}

/** Whether a change of `delta` is an improvement, where a higher figure may be the worse one. */
export function direction(delta: number, higherIsWorse: boolean): Direction {
  if (Math.abs(delta) < 0.005) return null;
  return delta > 0 !== higherIsWorse ? "better" : "worse";
}
