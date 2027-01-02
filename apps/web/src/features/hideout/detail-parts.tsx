import type { ReactNode } from "react";

/** What the details are about, under its name. Under a row, which has the name already, only this. */
export const Hero = ({
  name,
  about,
  picture,
  inline,
}: {
  name: string;
  about: string;
  picture: ReactNode;
  inline: boolean;
}) => (
  <div className="flex items-center gap-3">
    {!inline && picture}
    <div className="min-w-0">
      {!inline && <h2 className="text-20 font-semibold leading-[1.2]">{name}</h2>}
      <p className="text-[var(--color-muted-foreground)]">{about}</p>
    </div>
  </div>
);

/** A line of the details with something at its end. */
export const DetailLine = ({ end, children }: { end: ReactNode; children: ReactNode }) => (
  <li className="flex items-center gap-2.5 py-1 text-sm">
    {children} {end}
  </li>
);

export const QUIET = "shrink-0 text-13 text-[var(--color-muted-foreground)]";
