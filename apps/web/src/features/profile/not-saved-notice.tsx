import { unreadableQuestLog, usePlayerProfile, useQuestProgress } from "@tarkov/data";

/** Says so when changes to the player's profile or quests only last as long as the page. */
export function NotSavedNotice() {
  const { isStored: isProfileStored } = usePlayerProfile();
  const { isStored } = useQuestProgress();
  if (isStored) return null;
  return (
    <p
      role="alert"
      className="rounded-[var(--radius-panel)] border border-[var(--color-destructive)] bg-[var(--color-card)] px-4 py-3 text-sm"
    >
      {isProfileStored && unreadableQuestLog() === "newer"
        ? "Your changes to quests aren’t being saved: a newer version of the site has been open in this browser. Reload the page to use it."
        : "Your changes aren't being saved: this browser's storage is full or turned off."}
    </p>
  );
}
