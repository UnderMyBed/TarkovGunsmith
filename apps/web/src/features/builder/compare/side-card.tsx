import type { Ref } from "react";
import { Link } from "@tanstack/react-router";
import { Button, buttonVariants, cn } from "@tarkov/ui";
import { GunPicture } from "../../builds/gun-picture.js";
import type { Compared } from "./compare-figures.js";

const CARD =
  "flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-card)]";

/** One of the two builds: what it is, and what can be done with it. */
export function SideCard({
  ref,
  label,
  side,
  problems,
  primary,
  onChange,
  onUse,
}: {
  ref: Ref<HTMLButtonElement>;
  /** "First build" */
  label: string;
  side: Compared | null;
  /** What is wrong with the build. */
  problems: readonly string[];
  /** The one the player is weighing up: its button is the page's main one. */
  primary: boolean;
  onChange: () => void;
  /** Saves it as a build of the player's and opens that. */
  onUse: (side: Compared) => void;
}) {
  if (side === null) {
    return (
      <section
        aria-label={label}
        className={cn(CARD, "items-center justify-center border-dashed px-4 py-8 text-sm")}
      >
        <Button ref={ref} variant="secondary" className="h-11" onClick={onChange}>
          Pick a build
        </Button>
      </section>
    );
  }
  const { figures, name, savedId } = side;
  const parts = figures?.resolved.placed.length ?? 0;
  const use = cn("h-11 px-3 max-sm:text-13");
  return (
    <section aria-label={label} className={CARD}>
      {figures !== null && (
        <GunPicture
          picture={figures.picture}
          weaponId={figures.bench.weapon.id}
          className="aspect-[1.8] w-full sm:aspect-[3.6]"
        />
      )}
      <div className="flex flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-3 sm:px-4">
        <div className="min-w-0 flex-[1_1_9rem]">
          <h2 className="break-words text-base font-semibold leading-snug sm:text-lg">{name}</h2>
          <p className="text-13 text-[var(--color-muted-foreground)]">
            {figures === null
              ? "Its gun is no longer in the game."
              : `${parts} ${parts === 1 ? "part" : "parts"}${savedId === null ? "" : ", yours"}`}
          </p>
          {problems.map((problem) => (
            <p key={problem} className="text-13 text-[var(--color-worse)]">
              {problem}
            </p>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            ref={ref}
            variant="secondary"
            className={use}
            aria-label={`Change ${name}`}
            onClick={onChange}
          >
            Change
          </Button>
          {figures !== null &&
            (savedId === null ? (
              <Button
                variant={primary ? "default" : "secondary"}
                className={use}
                aria-label={`Use ${name}`}
                onClick={() => onUse(side)}
              >
                Use this one
              </Button>
            ) : (
              <Link
                to="/builds/$id"
                params={{ id: savedId }}
                aria-label={`Use ${name}`}
                className={cn(buttonVariants({ variant: primary ? "default" : "secondary" }), use)}
              >
                Use this one
              </Link>
            ))}
        </div>
      </div>
    </section>
  );
}
