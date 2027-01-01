import { useMemo, useState } from "react";
import { useTasks, type PlayerProfile } from "@tarkov/data";
import { Input, focusRing, cn } from "@tarkov/ui";
import { Panel } from "./panel.js";

/** The quests that open an offer, or ask for a gun, to tick off. */
export function QuestList({
  profile,
  onChange,
}: {
  profile: PlayerProfile;
  onChange: (next: PlayerProfile) => void;
}) {
  const tasks = useTasks();
  const [search, setSearch] = useState("");
  const [hideDone, setHideDone] = useState(false);
  const done = useMemo(() => new Set(profile.completedQuests ?? []), [profile.completedQuests]);
  const all = tasks.data ?? [];
  const words = search.trim().toLowerCase();
  const shown = all.filter(
    (t) => !(hideDone && done.has(t.normalizedName)) && t.name.toLowerCase().includes(words),
  );
  // A quest ticked before the data dropped it stays stored, and isn't counted.
  const count = all.filter((t) => done.has(t.normalizedName)).length;

  const toggle = (quest: string, on: boolean) => {
    const next = new Set(done);
    if (on) next.add(quest);
    else next.delete(quest);
    onChange({ ...profile, completedQuests: [...next] });
  };

  return (
    <Panel title="Quests you’ve finished">
      <p className="text-sm text-[var(--color-foreground-2)]">
        Only the quests that unlock guns, parts or ammo, or ask for a gun.{" "}
        {all.length > 0 && `You’ve finished ${count} of ${all.length}.`}
      </p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Input
          type="search"
          aria-label="Search quests"
          placeholder="Search quests"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-11 w-full sm:w-[340px]"
        />
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={hideDone}
            onChange={(e) => setHideDone(e.target.checked)}
            className={cn("h-5 w-5 accent-[var(--color-primary)]", focusRing)}
          />
          Hide finished
        </label>
      </div>
      {tasks.error ? (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          The quest list didn&apos;t load. Reload the page.
        </p>
      ) : tasks.isLoading ? (
        <p className="text-sm text-[var(--color-muted-foreground)]">Loading quests…</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-[var(--color-muted-foreground)]">
          {words === "" ? "You’ve finished them all." : `No quest matches “${search.trim()}”.`}
        </p>
      ) : (
        <ul
          aria-label="Quests"
          className="grid gap-x-6 text-sm sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          {shown.map((t) => (
            <li key={t.normalizedName}>
              <label className="flex min-h-11 cursor-pointer items-center gap-2.5 py-1 sm:min-h-9">
                <input
                  type="checkbox"
                  checked={done.has(t.normalizedName)}
                  onChange={(e) => toggle(t.normalizedName, e.target.checked)}
                  className={cn("h-5 w-5 shrink-0 accent-[var(--color-primary)]", focusRing)}
                />
                {t.name}
              </label>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
