import { useState } from "react";
import { Button, Input, cn } from "@tarkov/ui";

const MAX_LEVEL = 99;
const inRange = (level: number) => Math.min(MAX_LEVEL, Math.max(1, level));

/** The player's level, typed or stepped, from 1 to 99. Its label is the page's, for `id`. */
export function LevelInput({
  id,
  level,
  onChange,
  joined = false,
}: {
  id: string;
  level: number;
  onChange: (level: number) => void;
  /** Drawn as one control, with no gaps. */
  joined?: boolean;
}) {
  /** What is typed, while it is being typed: blank or not a number leaves the level as it was. */
  const [typed, setTyped] = useState<string | null>(null);
  const step = cn("h-11 w-11 px-0 text-lg", joined && "border-0 focus-visible:-outline-offset-2");
  return (
    <div
      className={cn(
        "flex items-center",
        joined ? "rounded-[var(--radius)] border border-[var(--color-border-strong)]" : "gap-2",
      )}
    >
      <Button
        variant="secondary"
        className={step}
        aria-label="One level down"
        disabled={level <= 1}
        onClick={() => onChange(inRange(level - 1))}
      >
        −
      </Button>
      <Input
        id={id}
        inputMode="numeric"
        value={typed ?? String(level)}
        onChange={(e) => {
          setTyped(e.target.value);
          const next = Number.parseInt(e.target.value, 10);
          if (!Number.isNaN(next)) onChange(inRange(next));
        }}
        onBlur={() => setTyped(null)}
        className={cn(
          "h-11 text-center",
          joined ? "w-14 rounded-none border-0 font-mono text-base" : "w-16 text-lg",
        )}
      />
      <Button
        variant="secondary"
        className={step}
        aria-label="One level up"
        disabled={level >= MAX_LEVEL}
        onClick={() => onChange(inRange(level + 1))}
      >
        +
      </Button>
    </div>
  );
}
