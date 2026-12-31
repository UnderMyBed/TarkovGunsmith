import { cn } from "@tarkov/ui";

/** One figure before and after a change, coloured and said to be better or worse. */
export function Figure({
  label,
  from,
  to,
  format,
  lowerIsBetter = false,
}: {
  label: string;
  from: number;
  to: number;
  format: (value: number) => string;
  lowerIsBetter?: boolean;
}) {
  const same = format(from) === format(to);
  const better = lowerIsBetter ? to < from : to > from;
  return (
    <>
      <dt className="text-[var(--color-muted-foreground)]">{label}</dt>
      <dd className="font-mono tabular-nums">
        {format(from)} to{" "}
        <span
          className={cn(
            !same && (better ? "text-[var(--color-better)]" : "text-[var(--color-worse)]"),
          )}
        >
          {format(to)}
          {!same && <span className="sr-only"> ({better ? "better" : "worse"})</span>}
        </span>
      </dd>
    </>
  );
}
