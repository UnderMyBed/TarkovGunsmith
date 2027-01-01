import { useId, useState, type ReactNode } from "react";
import {
  mergeImport,
  readPlayerProfile,
  readQuestProgress,
  setPlayerProfile,
  setQuestProgress,
  type ImportedProgress,
  type SyncCause,
} from "@tarkov/data";
import { Button, Input } from "@tarkov/ui";
import {
  useTarkovTrackerSync,
  type SyncErrorKind,
  type UseTarkovTrackerSyncResult,
} from "./useTarkovTrackerSync.js";
import { Panel } from "./panel.js";
import { useImportQuests } from "./use-import-quests.js";
import { useKeptFocus } from "./use-kept-focus.js";

const ERRORS: Record<SyncErrorKind, string> = {
  "token-invalid":
    "TarkovTracker didn’t accept that token. Check that you copied all of it, and that it has the “Get Progression” permission.",
  "rate-limited": "TarkovTracker is busy. Try again in a minute.",
  network: "TarkovTracker didn’t answer. Your profile hasn’t changed.",
  "shape-mismatch":
    "TarkovTracker’s data has changed and we can’t read it yet. Your profile hasn’t changed.",
  "quest-list": "Our quest list didn’t load, so nothing was imported. Reload the page.",
};

/** Adds an import to the player's progress as it is stored now, whenever it was asked for. */
function applyImport(imported: ImportedProgress, cause: SyncCause): void {
  const { profile, hasProfile } = readPlayerProfile();
  const { level, flea } = imported;
  // The first import is also what sets the profile, checked against the quests it brings.
  const mode = cause === "connect" || !hasProfile ? "advanced" : profile.mode;
  setPlayerProfile({ ...profile, level, flea, mode });
  setQuestProgress(mergeImport(readQuestProgress().progress, imported));
}

/**
 * Brings the player's level, faction and quests over from TarkovTracker. Importing again catches
 * up with it, and keeps what the player has done here.
 */
export function TarkovTrackerCard() {
  const { quests, error } = useImportQuests();
  const sync = useTarkovTrackerSync({ onImport: applyImport, quests, questsError: error });
  const { detail } = sync;
  const rest = useKeptFocus<HTMLDivElement>(detail.state);
  return (
    <Panel title="Import from TarkovTracker">
      <p className="text-sm text-[var(--color-foreground-2)]">
        Paste a read-only token to bring in your level, faction and quests. Quests you&apos;ve
        finished here stay finished, unless TarkovTracker has them failed. Trader levels aren&apos;t
        in it, so set those yourself.
      </p>
      <div ref={rest} tabIndex={-1} className="flex flex-col gap-3 outline-none">
        {/* Always here, so what it comes to say is announced. */}
        <p role="status" className="text-sm empty:hidden">
          {detail.state === "synced" &&
            `Imported: level ${detail.playerLevel}, ${detail.doneCount} finished ${detail.doneCount === 1 ? "quest" : "quests"} and ${detail.startedCount} in progress.`}
          {detail.state === "connected" &&
            "Your token is saved in this browser. Import again to catch up with your progress."}
        </p>
        {detail.state === "disconnected" || detail.state === "syncing" ? (
          <TokenForm busy={detail.state === "syncing"} onImport={(t) => void sync.connect(t)} />
        ) : detail.state === "error" ? (
          <>
            <p role="alert" className="text-sm text-[var(--color-destructive)]">
              {ERRORS[detail.kind]}
            </p>
            {detail.kind === "token-invalid" ? (
              <TokenForm busy={false} onImport={(t) => void sync.connect(t)} />
            ) : (
              <Again sync={sync}>Try again</Again>
            )}
          </>
        ) : (
          <Again sync={sync}>Import again</Again>
        )}
      </div>
    </Panel>
  );
}

function Again({ sync, children }: { sync: UseTarkovTrackerSyncResult; children: ReactNode }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button className="h-11" onClick={() => void sync.reSync()}>
        {children}
      </Button>
      <Button variant="secondary" className="h-11" onClick={() => sync.disconnect()}>
        Forget the token
      </Button>
    </div>
  );
}

function TokenForm({ busy, onImport }: { busy: boolean; onImport: (token: string) => void }) {
  const [token, setToken] = useState("");
  const noteId = useId();
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (token.trim() !== "") onImport(token.trim());
      }}
    >
      <div className="flex gap-2">
        <Input
          type="password"
          autoComplete="off"
          aria-label="TarkovTracker token"
          aria-describedby={noteId}
          placeholder="Token"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          className="h-11 min-w-0 flex-1"
        />
        <Button type="submit" className="h-11" disabled={busy || token.trim() === ""}>
          {busy ? "Importing…" : "Import"}
        </Button>
      </div>
      <p id={noteId} className="text-13 text-[var(--color-muted-foreground)]">
        Make one in{" "}
        <a
          href="https://tarkovtracker.io/settings"
          target="_blank"
          rel="noreferrer noopener"
          className="text-[var(--color-primary-text)] underline underline-offset-2"
        >
          TarkovTracker&apos;s settings
        </a>{" "}
        with the “Get Progression” permission. It stays in this browser and goes only to
        TarkovTracker.
      </p>
    </form>
  );
}
