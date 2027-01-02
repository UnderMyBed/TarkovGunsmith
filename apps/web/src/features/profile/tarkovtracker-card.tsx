import { useId, useState, type ReactNode } from "react";
import {
  mergeHideout,
  mergeImport,
  readHideoutLog,
  readPlayerProfile,
  readQuestProgress,
  setHideoutLog,
  setPlayerProfile,
  setQuestProgress,
  useHideoutData,
  useQuestData,
  type ImportedHideout,
  type ImportedProgress,
  type SyncCause,
} from "@tarkov/data";
import { Button, Input } from "@tarkov/ui";
import {
  useTarkovTrackerSync,
  type SyncErrorKind,
  type SyncState,
} from "./useTarkovTrackerSync.js";
import { Panel } from "./panel.js";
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
function applyImport(
  imported: ImportedProgress,
  cause: SyncCause,
  hideout: ImportedHideout | null,
): void {
  const { profile, hasProfile } = readPlayerProfile();
  const { level, flea } = imported;
  // The first import is also what sets the profile, checked against the quests it brings.
  const mode = cause === "connect" || !hasProfile ? "advanced" : profile.mode;
  setPlayerProfile({ ...profile, level, flea, mode });
  setQuestProgress(mergeImport(readQuestProgress().progress, imported));
  if (hideout !== null) setHideoutLog(mergeHideout(readHideoutLog().log, hideout));
}

type Synced = Extract<SyncState, { state: "synced" }>;

/** What an import brought, as sentences. */
function importedText(synced: Synced): string {
  const { playerLevel, doneCount, questCount, startedCount, failedCount } = synced;
  const rest =
    failedCount === 0
      ? ` and ${startedCount} in progress`
      : `, ${startedCount} in progress and ${failedCount} failed`;
  const quests = `${doneCount} of ${questCount} quests finished${rest}`;
  return `Imported: level ${playerLevel}, ${quests}.${hideoutText(synced.hideout)}`;
}

function hideoutText(hideout: Synced["hideout"]): string {
  if (hideout === "none") return "";
  if (hideout === "failed") {
    return (
      " Our hideout data didn’t load, so your hideout wasn’t imported. " +
      "Reload the page and import again."
    );
  }
  const { stations, items } = hideout;
  if (stations > 0) {
    const built = `${stations} ${stations === 1 ? "station" : "stations"} built`;
    return ` Your hideout levels came in too: ${built}.`;
  }
  return items ? " Your hideout’s item counts came in too." : "";
}

/**
 * Brings the player's level, faction, quests and hideout over from TarkovTracker. Importing
 * again catches up with it, and keeps what the player has done here.
 */
export function TarkovTrackerCard() {
  // Both are large files, so they're loaded beside the first import and not with the page.
  const [asked, setAsked] = useState(false);
  const { data, error } = useQuestData({ enabled: asked });
  const hideout = useHideoutData({ enabled: asked });
  const sync = useTarkovTrackerSync({
    onImport: applyImport,
    quests: data?.quests,
    questsError: error,
    stations: hideout.data?.stations,
    stationsError: hideout.error,
  });
  const connect = (token: string) => {
    setAsked(true);
    void sync.connect(token);
  };
  const again = () => {
    setAsked(true);
    void sync.reSync();
  };
  const { detail } = sync;
  const rest = useKeptFocus<HTMLDivElement>(detail.state);
  return (
    <Panel id="tarkovtracker" title="Import from TarkovTracker">
      <p className="text-sm text-[var(--color-foreground-2)]">
        Paste a read-only token to bring in your level, faction, quests and hideout. Quests
        you&apos;ve finished here stay finished, unless TarkovTracker has them failed. Station
        levels only go up, and items collected for a level it brings in come off your counts. Trader
        levels aren&apos;t in it, so set those yourself.
      </p>
      <div ref={rest} tabIndex={-1} className="flex flex-col gap-3 outline-none">
        {/* Always here, so what it comes to say is announced. */}
        <p role="status" className="text-sm empty:hidden">
          {detail.state === "synced" && importedText(detail)}
          {detail.state === "connected" &&
            "Your token is saved in this browser. Import again to catch up with your progress."}
        </p>
        {detail.state === "disconnected" || detail.state === "syncing" ? (
          <TokenForm busy={detail.state === "syncing"} onImport={connect} />
        ) : detail.state === "error" ? (
          <>
            <p role="alert" className="text-sm text-[var(--color-destructive)]">
              {ERRORS[detail.kind]}
            </p>
            {detail.kind === "token-invalid" ? (
              <TokenForm busy={false} onImport={connect} />
            ) : (
              <Again onAgain={again} onForget={() => sync.disconnect()}>
                Try again
              </Again>
            )}
          </>
        ) : (
          <Again onAgain={again} onForget={() => sync.disconnect()}>
            Import again
          </Again>
        )}
      </div>
    </Panel>
  );
}

function Again({
  onAgain,
  onForget,
  children,
}: {
  onAgain: () => void;
  onForget: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button className="h-11" onClick={onAgain}>
        {children}
      </Button>
      <Button variant="secondary" className="h-11" onClick={onForget}>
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
