import type { ReactNode } from "react";

/** What a row of the keep list and the hideout shows, inside its link. */
export function Line({
  picture,
  name,
  text,
  aside,
  spoken,
}: {
  picture: ReactNode;
  name: string;
  text: string;
  aside: string;
  /** `aside` for a screen reader, where it is too short to be read out. */
  spoken?: string;
}) {
  return (
    <>
      {picture}
      <span className="min-w-0 flex-1 break-words">
        <b className="block text-sm font-semibold leading-[1.3]">{name}</b>{" "}
        <span className="block text-13 leading-[1.35] text-[var(--color-muted-foreground)]">
          {text}
        </span>
      </span>{" "}
      {aside !== "" && (
        <span className="shrink-0 whitespace-nowrap font-mono text-sm font-medium">
          <span aria-hidden={spoken !== undefined || undefined}>{aside}</span>
          {spoken !== undefined && <span className="sr-only">{spoken}</span>}
        </span>
      )}
    </>
  );
}
