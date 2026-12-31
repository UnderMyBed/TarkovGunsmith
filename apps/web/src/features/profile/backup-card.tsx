import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  clearPlayerProfile,
  setPlayerProfile,
  usePlayerProfile,
  type PlayerProfile,
} from "@tarkov/data";
import { Button } from "@tarkov/ui";
import { addBuilds, readBackup, writeBackup, type AddedBuilds } from "../builds/backup.js";
import { useSavedBuilds } from "../builds/saved-builds.js";
import { Panel, Setting } from "./panel.js";
import { useKeptFocus } from "./use-kept-focus.js";
import { profileText } from "./profile-text.js";

const builds = (n: number) => `${n} ${n === 1 ? "build" : "builds"}`;

/** What loading a file did to the builds, as sentences. */
function report({ added, same, refused }: AddedBuilds, unreadable: number): string {
  const lines = [
    added + same + refused + unreadable === 0
      ? "There are no builds in the file."
      : added > 0
        ? `Added ${builds(added)}.`
        : "No builds were added.",
  ];
  if (same > 0) lines.push(`${builds(same)} ${same === 1 ? "was" : "were"} already here.`);
  if (unreadable > 0) lines.push(`${builds(unreadable)} in the file can’t be read.`);
  if (refused > 0) {
    lines.push(`This browser wouldn’t store ${builds(refused)}: its storage is full or off.`);
  }
  return lines.join(" ");
}

/** What went into a backup file, and what couldn't. */
function savedText(hasProfile: boolean, count: number, unreadable: number): string {
  const what = [...(hasProfile ? ["your profile"] : []), ...(count > 0 ? [builds(count)] : [])];
  const lines = [
    what.length === 0
      ? "The file is empty: there’s no profile or build here yet."
      : `Saved ${what.join(" and ")}.`,
  ];
  if (unreadable > 0) {
    lines.push(
      `${builds(unreadable)} here can’t be read by this version of the site, so ${unreadable === 1 ? "it isn’t" : "they aren’t"} in the file. Don’t clear this browser’s data if you want to keep ${unreadable === 1 ? "it" : "them"}.`,
    );
  }
  return lines.join(" ");
}

/** What is kept in this browser, and taking it elsewhere. */
export function BackupCard() {
  const { profile, hasProfile } = usePlayerProfile();
  const saved = useSavedBuilds();
  const file = useRef<HTMLInputElement>(null);
  const [said, setSaid] = useState<{ text: string; failed: boolean } | null>(null);
  /** The file's profile, while the player decides between it and theirs. */
  const [offered, setOffered] = useState<PlayerProfile | null>(null);
  const [removing, setRemoving] = useState(false);
  const rest = useKeptFocus<HTMLDivElement>(`${offered !== null} ${removing}`);

  const save = () => {
    const now = new Date();
    const text = writeBackup(hasProfile ? profile : null, now);
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `tarkovgunsmith-backup-${now.toISOString().slice(0, 10)}.json`;
    link.click();
    // The download has the blob by the next task; revoking in this one cancels it in some browsers.
    setTimeout(() => URL.revokeObjectURL(url), 0);
    setSaid({
      text: savedText(hasProfile, saved.builds.length, saved.unreadable),
      failed: saved.unreadable > 0,
    });
  };

  const load = async (chosen: File) => {
    setOffered(null);
    const backup = readBackup(await chosen.text().catch(() => ""));
    if (backup === null) {
      setSaid({ text: "That isn’t a backup file from this site.", failed: true });
      return;
    }
    const result = addBuilds(backup.builds);
    setSaid({ text: report(result, backup.unreadable), failed: result.refused > 0 });
    if (backup.profile === null) return;
    if (!hasProfile) setPlayerProfile(backup.profile);
    else if (JSON.stringify(backup.profile) !== JSON.stringify(profile)) setOffered(backup.profile);
  };

  return (
    <Panel title="On this device">
      <p className="text-sm text-[var(--color-foreground-2)]">
        Your profile and builds are kept in this browser only. Clearing its data deletes them, so
        save a backup file now and then, or to move to another device.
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
            text={`The file also has a profile: ${profileText(offered)}. Use it in place of yours?`}
            yes="Use the file’s profile"
            no="Keep mine"
            onYes={() => {
              setPlayerProfile(offered);
              setOffered(null);
              setSaid({ text: "Your profile is now the file’s.", failed: false });
            }}
            onNo={() => setOffered(null)}
          />
        )}
        {hasProfile &&
          (removing ? (
            <Question
              text="Remove your level, traders and quests from this browser? Your builds stay."
              yes="Remove my profile"
              no="Keep it"
              onYes={() => {
                clearPlayerProfile();
                setRemoving(false);
                setSaid({ text: "Your profile was removed.", failed: false });
              }}
              onNo={() => setRemoving(false)}
            />
          ) : (
            <div className="border-t border-[var(--color-border)] pt-2">
              <Button variant="ghost" className="-ml-2 h-11 px-2" onClick={() => setRemoving(true)}>
                Remove my profile
              </Button>
            </div>
          ))}
      </div>
    </Panel>
  );
}

function Question({
  text,
  yes,
  no,
  onYes,
  onNo,
}: {
  text: string;
  yes: string;
  no: string;
  onYes: () => void;
  onNo: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-2.5 rounded-[var(--radius)] border border-[var(--color-border-strong)] bg-[var(--color-ask)] px-3 py-3 text-sm"
    >
      <p>{text}</p>
      <div className="flex flex-wrap gap-2">
        <Button className="h-11" onClick={onYes}>
          {yes}
        </Button>
        <Button variant="secondary" className="h-11" onClick={onNo}>
          {no}
        </Button>
      </div>
    </div>
  );
}
