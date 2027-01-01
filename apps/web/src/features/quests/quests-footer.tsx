import { Link } from "@tanstack/react-router";
import { cn, focusRing } from "@tarkov/ui";
import { dataDate } from "../nav/data-date.js";

/** What finished quests change on the other pages, and how old the quests are. */
export function QuestsFooter({
  hasProfile,
  checksQuests,
  dataAsOf,
}: {
  hasProfile: boolean;
  /** Whether the profile has Builds and Ammo go by the player's finished quests. */
  checksQuests: boolean;
  dataAsOf: string;
}) {
  const profile = (
    <Link
      to="/profile"
      className={cn(
        "text-[var(--color-primary-text)] underline underline-offset-2",
        "max-[43.8125rem]:-my-3.5 max-[43.8125rem]:inline-block max-[43.8125rem]:py-3.5",
        focusRing,
      )}
    >
      your profile
    </Link>
  );
  return (
    <footer className="flex flex-wrap justify-between gap-x-6 gap-y-1 text-[12.5px] text-[var(--color-muted-foreground)]">
      {!hasProfile ? (
        <p>Builds and Ammo count everything as unlocked until you set {profile}.</p>
      ) : checksQuests ? (
        <p>Marking a quest done also updates what Builds and Ammo say you can buy.</p>
      ) : (
        <p>
          Builds and Ammo count every quest as done. To have them go by this list, turn on “Check
          quests” in {profile}.
        </p>
      )}
      <p>Data from tarkov.dev, {dataDate(dataAsOf)}.</p>
    </footer>
  );
}
