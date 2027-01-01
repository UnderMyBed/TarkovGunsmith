import { Link } from "@tanstack/react-router";
import { Card, buttonVariants, cn } from "@tarkov/ui";

/** What to do with no quests on the list. */
export function FirstVisit() {
  return (
    <Card className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-8 gap-y-4 p-5 max-[43.8125rem]:grid-cols-1">
      <div>
        <h2 className="text-lg font-semibold leading-[1.45]">Add the quests you have in game</h2>
        <p className="mt-1 max-w-[68ch] text-[var(--color-foreground-2)]">
          Search for each one and add it. Earlier quests in the same line get marked done for you.
          Then this page shows which map to raid and what to take.
        </p>
      </div>
      <Link
        to="/profile"
        className={cn(
          buttonVariants({ variant: "secondary" }),
          "h-11 text-15 font-semibold text-[var(--color-primary-text)]",
        )}
      >
        Bring them in from TarkovTracker
      </Link>
    </Card>
  );
}
