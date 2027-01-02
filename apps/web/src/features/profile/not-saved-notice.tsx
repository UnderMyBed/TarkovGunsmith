import {
  unreadableHideoutLog,
  unreadableQuestLog,
  useHideoutLog,
  usePlayerProfile,
  useQuestProgress,
} from "@tarkov/data";

/** Says so when changes to the player's profile, quests or hideout only last as long as the page. */
export function NotSavedNotice() {
  const { isStored: isProfileStored } = usePlayerProfile();
  const { isStored: areQuestsStored } = useQuestProgress();
  const { isStored: isHideoutStored } = useHideoutLog();
  if (areQuestsStored && isHideoutStored) return null;
  const newerQuests = !areQuestsStored && isProfileStored && unreadableQuestLog() === "newer";
  const newerHideout = !isHideoutStored && unreadableHideoutLog() === "newer";
  const refused = (!areQuestsStored && !newerQuests) || (!isHideoutStored && !newerHideout);
  const what = [...(newerQuests ? ["quests"] : []), ...(newerHideout ? ["your hideout"] : [])];
  return (
    <p
      role="alert"
      className="rounded-[var(--radius-panel)] border border-[var(--color-destructive)] bg-[var(--color-card)] px-4 py-3 text-sm"
    >
      {refused
        ? "Your changes aren't being saved: this browser's storage is full or turned off."
        : `Your changes to ${what.join(" and ")} aren’t being saved: a newer version of the site has been open in this browser. Reload the page to use it.`}
    </p>
  );
}
