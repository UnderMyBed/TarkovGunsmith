import type { RefObject } from "react";

/** A page's heading, loading or loaded. It can be given focus when what had it goes away. */
export function PageTitle({
  ref,
  children,
}: {
  ref: RefObject<HTMLHeadingElement | null>;
  children: string;
}) {
  return (
    <h1 ref={ref} tabIndex={-1} className="text-[27px] font-bold leading-[1.15] focus:outline-none">
      {children}
    </h1>
  );
}
