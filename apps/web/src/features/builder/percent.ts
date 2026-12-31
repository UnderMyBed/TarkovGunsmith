/** A signed percent as upstream reports it: "+16%", "−10.3%", "0%". */
export function signedPercent(percent: number): string {
  const rounded = Number(percent.toFixed(1));
  if (rounded === 0) return "0%";
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded)}%`;
}
