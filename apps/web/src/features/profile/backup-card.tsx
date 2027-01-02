import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  clearPlayerProfile,
  isQuestLogHeld,
  setHideoutLog,
  unreadableHideoutLog,
  unreadableQuestLog,
  useHideoutLog,
  usePlayerProfile,
  useQuestProgress,
  type HideoutLog,
} from "@tarkov/data";
import { Button } from "@tarkov/ui";
import {
  addBuilds,
  hasQuests,
  questsToSave,
  readBackup,
  replaceProgress,
  takeProgress,
  writeBackup,
  type Offer,
} from "../builds/backup.js";
import { hideoutToSave, takeHideout } from "../builds/hideout-backup.js";
import { useSavedBuilds } from "../builds/saved-builds.js";
import { Question } from "./backup-question.js";
import {
  builds,
  hideoutOfferText,
  loadedText,
  offerText,
  removeText,
  report,
  savedText,
  unreadableText,
} from "./backup-text.js";
import { Panel, Setting } from "./panel.js";
import { useKeptFocus } from "./use-kept-focus.js";

/** What is stored here that this version of the site can't read. */
const readUnreadable = () => ({
  quests: unreadableQuestLog() !== null,
  hideout: unreadableHideoutLog() !== null,
});

/** What is kept in this browser, and taking it elsewhere. */
export function BackupCard() {
  const { profile, hasProfile } = usePlayerProfile();
  const mine = useQuestProgress().progress;
  const hideout = useHideoutLog();
  const saved = useSavedBuilds();
  const file = useRef<HTMLInputElement>(null);
  const [said, setSaid] = useState<{ text: string; failed: boolean } | null>(null);
  /** What the file has, while the player decides between it and theirs. */
  const [offered, setOffered] = useState<Offer | null>(null);
  /** The file's hideout, which is asked about once the rest is decided. */
  const [offeredHideout, setOfferedHideout] = useState<HideoutLog | null>(null);
  const [removing, setRemoving] = useState(false);
  const rest = useKeptFocus<HTMLDivElement>(
    `${offered !== null} ${offeredHideout !== null} ${removing}`,
  );

  const save = () => {
    const now = new Date();
    const ownProfile = hasProfile ? profile : null;
    const unreadable = { ...readUnreadable(), builds: saved.unreadable };
    // Beside a list that can't be read, finished quests are the profile's alone.
    const hasOwnQuests = !unreadable.quests || isQuestLogHeld();
    const text = writeBackup(ownProfile, now);
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `tarkovgunsmith-backup-${now.toISOString().slice(0, 10)}.json`;
    link.click();
    // The download has the blob by the next task; revoking in this one cancels it in some browsers.
    setTimeout(() => URL.revokeObjectURL(url), 0);
    setSaid({
      text: savedText(
        {
          profile: hasProfile,
          quests: hasOwnQuests && questsToSave(ownProfile) !== null,
          hideout: hideoutToSave() !== null,
          builds: saved.builds.length,
        },
        unreadable,
      ),
      failed: unreadable.builds > 0 || unreadable.quests || unreadable.hideout,
    });
  };

  const load = async (chosen: File) => {
    setOffered(null);
    setOfferedHideout(null);
    const backup = readBackup(await chosen.text().catch(() => ""));
    if (backup === null) {
      setSaid({ text: "That isn’t a backup file from this site.", failed: true });
      return;
    }
    const result = addBuilds(backup.builds);
    const { took, offer } = takeProgress(backup);
    const theirs = takeHideout(backup.hideout);
    const { questsUnreadable, hideoutUnreadable } = backup;
    setSaid({
      text:
        loadedText(took, theirs.took) +
        report(result, backup.unreadable) +
        unreadableText(questsUnreadable, hideoutUnreadable),
      failed: result.refused > 0 || questsUnreadable || hideoutUnreadable,
    });
    setOffered(offer);
    setOfferedHideout(theirs.offer);
  };

  const unreadable = readUnreadable();
  const remove = removeText(
    {
      profile: hasProfile,
      quests: hasQuests(mine) || unreadable.quests,
      hideout: hideout.hasLog || unreadable.hideout,
    },
    unreadable,
  );

  return (
    <Panel title="On this device">
      <p className="text-sm text-[var(--color-foreground-2)]">
        Your profile, quests, hideout and builds are kept in this browser only. Clearing its data
        deletes them, so save a backup file now and then, or to move to another device.
      </p>
      <Setting label="Saved builds">
        <Link
          to="/builds"
          className="text-sm text-[var(--color-primary-text)] underline underline-offset-2"
        >
          {builds(saved.builds.length)}
        </Link>
      </Setting>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" className="h-11" onClick={save}>
          Save a backup file
        </Button>
        <Button variant="secondary" className="h-11" onClick={() => file.current?.click()}>
          Load a backup file
        </Button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          aria-label="Backup file"
          tabIndex={-1}
          className="sr-only"
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            // Choosing the same file again has to count as a choice.
            e.target.value = "";
            if (chosen) void load(chosen);
          }}
        />
      </div>
      <div ref={rest} tabIndex={-1} className="flex flex-col gap-3 outline-none">
        <p
          role="status"
          className={said?.failed ? "text-sm text-[var(--color-destructive)]" : "text-sm"}
        >
          {said?.text}
        </p>
        {offered !== null && (
          <Question
            text={offerText(offered, mine)}
            yes={offered.profile === null ? "Use the file’s quests" : "Use the file’s profile"}
            no="Keep mine"
            onYes={() => {
              replaceProgress(offered);
              setOffered(null);
              setSaid({
                text:
                  offered.profile === null
                    ? "Your quests are now the file’s."
                    : "Your profile is now the file’s.",
                failed: false,
              });
            }}
            onNo={() => setOffered(null)}
          />
        )}
        {offered === null && offeredHideout !== null && (
          <Question
            text={hideoutOfferText(offeredHideout, hideout.log)}
            yes="Use the file’s hideout"
            no="Keep mine"
            onYes={() => {
              setHideoutLog(offeredHideout);
              setOfferedHideout(null);
              setSaid({ text: "Your hideout is now the file’s.", failed: false });
            }}
            onNo={() => setOfferedHideout(null)}
          />
        )}
        {remove !== null &&
          (removing ? (
            <Question
              text={remove.question}
              yes={remove.button}
              no={remove.keep}
              onYes={() => {
                clearPlayerProfile();
                setRemoving(false);
                setSaid({ text: remove.done, failed: false });
              }}
              onNo={() => setRemoving(false)}
            />
          ) : (
            <div className="border-t border-[var(--color-border)] pt-2">
              <Button variant="ghost" className="-ml-2 h-11 px-2" onClick={() => setRemoving(true)}>
                {remove.button}
              </Button>
            </div>
          ))}
      </div>
    </Panel>
  );
}
