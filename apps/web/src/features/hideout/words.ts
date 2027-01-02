import { formatRub } from "../builder/build-price.js";
import { plural } from "../text/words.js";

/** "₽35,000", "−₽34,716". */
export function rub(value: number): string {
  const rounded = Math.round(value);
  return (rounded < 0 ? "−" : "") + formatRub(Math.abs(rounded));
}

/** "₽832,000", "₽5.3 million". Below a thousand it is exact. */
export function shortRub(value: number): string {
  if (value < 1_000) return rub(value);
  const thousands = Math.round(value / 1_000);
  if (thousands < 1_000) return rub(thousands * 1_000);
  return `₽${Number((value / 1_000_000).toFixed(1)).toLocaleString("en-US")} million`;
}

/** "15 min", "1 hour", "1 h 58 min", "9 days 1 h". */
export function duration(seconds: number): string {
  if (seconds <= 0) return "no time";
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours >= 48) {
    const days = Math.floor(hours / 24);
    return `${days} days${hours % 24 === 0 ? "" : ` ${hours % 24} h`}`;
  }
  const rest = minutes % 60;
  return rest === 0 ? plural(minutes / 60, "hour") : `${Math.floor(minutes / 60)} h ${rest} min`;
}

/** " ×8", or "" for one. Of some things a craft uses up only a part: " ×0.66". */
export const times = (count: number): string =>
  count === 1 ? "" : ` ×${count.toLocaleString("en-US")}`;

/** Sentences one after the other, without the empty ones. */
export const sentences = (...parts: readonly string[]): string => parts.filter(Boolean).join(". ");
