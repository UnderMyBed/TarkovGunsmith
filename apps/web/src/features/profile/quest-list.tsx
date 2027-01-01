import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { readQuestProgress, setQuestProgress, useQuestProgress, useTasks } from "@tarkov/data";
import { Input, focusRing, cn } from "@tarkov/ui";
import { Panel } from "./panel.js";

/** A quest is finished, failed or the player's: ticking one here takes it off the other lists. */
function setFinished(quest: string, on: boolean): void {
  const { progress } = readQuestProgress();
  const others = (list: readonly string[]) => list.filter((slug) => slug !== quest);
  setQuestProgress({
    ...progress,
    done: on ? [...others(progress.done), quest] : others(progress.done),
    active: on ? others(progress.active) : progress.active,
    failed: on ? others(progress.failed) : progress.failed,
  });
}

/** The quests that open an offer, or ask for a gun, to tick off. */
export function QuestList() {
  const tasks = useTasks();
  const [search, setSearch] = useState("");
  const [hideDone, setHideDone] = useState(false);
  const { done: finished, faction } = useQuestProgress().progress;
  const done = useMemo(() => new Set(finished), [finished]);
  const all = (tasks.data ?? []).filter(
    (t) => faction === null || t.factionName === "Any" || t.factionName === faction,
  );
  const words = search.trim().toLowerCase();
  const shown = all.filter(
    (t) => !(hideDone && done.has(t.normalizedName)) && t.name.toLowerCase().includes(words),
  );
  // A quest ticked before the data dropped it stays stored, and isn't counted.
  const count = all.filter((t) => done.has(t.normalizedName)).length;

  return (
    <Panel title="Quests you’ve finished">
      <p className="text-sm text-[var(--color-foreground-2)]">
        Only the quests that unlock guns, parts or ammo, or ask for a gun.{" "}
        {all.length > 0 && `You’ve finished ${count} of these ${all.length}.`}{" "}
        <Link
          to="/quests"
          className="text-[var(--color-primary-text)] underline underline-offset-2 max-sm:-my-3 max-sm:inline-block max-sm:py-3"
        >
          See all your quests
        </Link>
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
                  onChange={(e) => setFinished(t.normalizedName, e.target.checked)}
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
