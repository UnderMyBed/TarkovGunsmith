import type { RefObject } from "react";

/** The page's heading, loading or loaded. It can be given focus when what had it goes away. */
export function QuestsTitle({ ref }: { ref: RefObject<HTMLHeadingElement | null> }) {
  return (
    <h1 ref={ref} tabIndex={-1} className="text-[27px] font-bold leading-[1.15] focus:outline-none">
      Quests
    </h1>
  );
}
