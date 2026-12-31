import { clsx } from "clsx";
import type { ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * `tailwind-merge` knows Tailwind's own sizes only. Told nothing of the `--text-*` tokens in
 * `styles/index.css`, it takes `text-13` for a colour and drops it when a colour follows.
 */
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ["11", "12", "13", "15", "20", "22", "56", "88"] } },
});

/**
 * Compose class names with `clsx` and dedupe conflicting Tailwind utilities
 * with `tailwind-merge`. Use inside every `className={cn(...)}` for predictable
 * variant overrides.
 */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
