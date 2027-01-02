import { cn } from "@tarkov/ui";
import type { MarkKind } from "./marks.js";

const TRIANGLE = "[clip-path:polygon(50%_0,100%_100%,0_100%)]";
const AROUND = "shadow-[0_0_0_2px_var(--color-map)]";
const AROUND_ON = "shadow-[0_0_0_2px_var(--color-map),0_0_0_4px_var(--color-foreground)]";

/**
 * What a mark looks like. Each kind has a shape of its own, so colour is never all there is. Sizes
 * are in pixels, as `marks.ts` has them to lay marks out by.
 */
export function MarkShape({
  kind,
  text = "",
  isOn = false,
  isMarked = false,
}: {
  kind: MarkKind;
  text?: string;
  isOn?: boolean;
  /** A way out that needs something, or a door for the player's own key. */
  isMarked?: boolean;
}) {
  const around = isOn ? AROUND_ON : AROUND;
  switch (kind) {
    case "quest":
      return (
        <span
          className={cn(
            "flex h-[26px] min-w-[26px] items-center justify-center whitespace-nowrap rounded-full bg-[var(--color-primary)] text-13 font-bold text-[var(--color-primary-foreground)]",
            text.length > 2 && "min-w-[40px] px-[8px]",
            isOn ? "shadow-[0_0_0_2px_var(--color-map),0_0_0_5px_var(--color-foreground)]" : AROUND,
          )}
        >
          {text}
        </span>
      );
    case "exit":
      return (
        <span
          className={cn(
            "block size-[16px] rounded-[4px] border-[3px] border-[var(--color-better)]",
            isMarked ? "bg-[var(--color-map)]" : "bg-[var(--color-better)]",
            around,
          )}
        />
      );
    case "transit":
    case "switch":
      return (
        <span
          className={cn(
            "block size-[16px] rounded-full border-[3px] bg-[var(--color-map)]",
            kind === "switch"
              ? "border-[var(--color-better)]"
              : "border-[var(--color-muted-foreground)]",
            around,
          )}
        />
      );
    case "boss":
      return (
        <span className="block drop-shadow-[0_0_1px_var(--color-map)]">
          <span
            className={cn(
              "block h-[18px] w-[20px]",
              isOn ? "bg-[var(--color-foreground)]" : "bg-[var(--color-worse)]",
              TRIANGLE,
            )}
          />
        </span>
      );
    case "lock":
      return (
        <span
          className={cn(
            "block rotate-45",
            isMarked
              ? "size-[12px] bg-[var(--color-primary)]"
              : "size-[10px] bg-[var(--color-door)]",
            around,
          )}
        />
      );
    case "stash":
      return (
        <span className="block size-[8px] rounded-full bg-[var(--color-foreground-2)] shadow-[0_0_0_1.5px_var(--color-map)]" />
      );
  }
}
