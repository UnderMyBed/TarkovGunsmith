import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchProgression,
  mapProgression,
  NetworkError,
  RateLimitedError,
  readPlayerProfile,
  readQuestProgress,
  ShapeMismatchError,
  TokenInvalidError,
  type ImportedProgress,
  type ImportQuest,
  type RawProgression,
  type SyncCause,
} from "@tarkov/data";

const STORAGE_KEY = "tg:tarkovtracker-token";

export type SyncErrorKind =
  | "token-invalid"
  | "rate-limited"
  | "network"
  | "shape-mismatch"
  /** The progression arrived but the quest list it maps onto failed to load. */
  | "quest-list";

export type SyncState =
  | { state: "disconnected" }
  /**
   * A token is stored in this browser but nothing has been fetched yet this session —
   * what a returning user lands in. Distinct from `syncing` (no request is in flight) and
   * from `synced` (there are no counts or `lastSyncedAt` to show). It exists because
   * `disconnected` means "no token in localStorage" and claiming that for someone who has
   * already connected hides the Re-sync and Disconnect controls behind a Connect button.
   * The design doc's non-goal "Background / periodic auto-sync — only explicit
   * user-triggered re-syncs" is why mounting does not fire a fetch of its own.
   */
  | { state: "connected" }
  | { state: "syncing" }
  | {
      state: "synced";
      lastSyncedAt: number;
      /** Every quest but the other side's. The counts are of these. */
      questCount: number;
      doneCount: number;
      /** Quests with something done that are neither finished nor failed. */
      startedCount: number;
      failedCount: number;
      playerLevel: number;
    }
  | { state: "error"; kind: SyncErrorKind; message: string };

export interface UseTarkovTrackerSyncArgs {
  /**
   * Called once an import succeeds, with what it says and what started it. It arrives some time
   * after it was asked for, so add it to the player's progress as stored by then.
   */
  onImport: (imported: ImportedProgress, cause: SyncCause) => void;
  /** Every quest an import is read against. */
  quests: readonly ImportQuest[] | undefined;
  /** The quest list's load error, if it failed: a waiting progression then fails too. */
  questsError?: Error | null;
}

/** A progression that has arrived, and what was asked for. */
interface Fetched {
  readonly raw: RawProgression;
  readonly cause: SyncCause;
  /** Whether there was a profile when it was asked for. */
  readonly hadProfile: boolean;
}

export interface UseTarkovTrackerSyncResult {
  state: SyncState["state"];
  detail: SyncState;
  /** Import with a freshly pasted token, and keep it unless TarkovTracker refuses it. */
  connect(token: string): Promise<void>;
  /** Re-run fetch against the already-stored token. */
  reSync(): Promise<void>;
  /** Wipe token + reset state. Profile stays untouched. */
  disconnect(): void;
}

function classifyError(err: unknown): { kind: SyncErrorKind; message: string } {
  if (err instanceof TokenInvalidError) return { kind: "token-invalid", message: err.message };
  if (err instanceof RateLimitedError) return { kind: "rate-limited", message: err.message };
  if (err instanceof ShapeMismatchError) return { kind: "shape-mismatch", message: err.message };
  if (err instanceof NetworkError) return { kind: "network", message: err.message };
  return { kind: "network", message: String(err) };
}

function readStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function forgetToken(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage that can't be written holds no token.
  }
}

export function useTarkovTrackerSync(args: UseTarkovTrackerSyncArgs): UseTarkovTrackerSyncResult {
  const [syncState, setSyncState] = useState<SyncState>(() =>
    readStoredToken() !== null ? { state: "connected" } : { state: "disconnected" },
  );

  // Keep the latest onImport/quests without invalidating connect/reSync's identity.
  // Refs aren't render output — React docs call out mutating `.current` directly in the
  // render body as unsafe under concurrent rendering (a render that gets discarded before
  // committing still performs the mutation, corrupting the ref for whichever render actually
  // lands). The effect runs after every commit, so `doSync`'s later async reads always see
  // the most recently committed args. See https://react.dev/reference/react/useRef.
  const propsRef = useRef(args);
  useEffect(() => {
    propsRef.current = args;
  });

  // A progression fetched before the quest list loaded, waiting to be mapped onto it. Only the
  // latest sync's: a new sync and a disconnect both clear it.
  const pending = useRef<Fetched | null>(null);
  // Bumped by every sync and by disconnect. A fetch that resolves under an older generation
  // was superseded, and its result is dropped rather than written over newer state.
  const generation = useRef(0);

  // An import still on its way when the page closes is dropped: by the time it arrived, it would
  // be written over whatever the player had changed since.
  useEffect(
    () => () => {
      generation.current++;
      pending.current = null;
    },
    [],
  );

  const failQuestList = useCallback((message: string) => {
    pending.current = null;
    setSyncState({ state: "error", kind: "quest-list", message });
  }, []);

  const finish = useCallback(
    ({ raw, cause, hadProfile }: Fetched, quests: readonly ImportQuest[]) => {
      pending.current = null;
      // The player removed their profile while this was on its way: it must not bring it back.
      if (hadProfile && !readPlayerProfile().hasProfile) {
        setSyncState(
          readStoredToken() === null ? { state: "disconnected" } : { state: "connected" },
        );
        return;
      }
      const imported = mapProgression(raw, quests);
      propsRef.current.onImport(imported, cause);
      const side = readQuestProgress().progress.faction ?? imported.faction;
      const mine = new Set(
        quests.filter((q) => q.faction === null || q.faction === side).map((q) => q.slug),
      );
      const count = (slugs: readonly string[]) => slugs.filter((slug) => mine.has(slug)).length;
      setSyncState({
        state: "synced",
        lastSyncedAt: Date.now(),
        questCount: mine.size,
        doneCount: count(imported.done),
        startedCount: count(imported.started),
        failedCount: count(imported.failed),
        playerLevel: imported.level,
      });
    },
    [],
  );

  const doSync = useCallback(
    async (token: string, cause: SyncCause) => {
      const mine = ++generation.current;
      pending.current = null;
      setSyncState({ state: "syncing" });
      const { hasProfile: hadProfile } = readPlayerProfile();
      try {
        const raw = await fetchProgression(token);
        if (mine !== generation.current) return;
        const fetched = { raw, cause, hadProfile };
        const { quests, questsError } = propsRef.current;
        if (quests !== undefined) finish(fetched, quests);
        else if (questsError) failQuestList(questsError.message);
        // The quest list is still loading: stay `syncing` and finish when it arrives (below).
        else pending.current = fetched;
      } catch (err) {
        if (mine !== generation.current) return;
        pending.current = null;
        const classified = classifyError(err);
        if (classified.kind === "token-invalid") forgetToken();
        setSyncState({ state: "error", ...classified });
      }
    },
    [finish, failQuestList],
  );

  const { quests, questsError } = args;
  useEffect(() => {
    if (pending.current === null) return;
    if (quests !== undefined) finish(pending.current, quests);
    else if (questsError) failQuestList(questsError.message);
  }, [quests, questsError, finish, failQuestList]);

  const connect = useCallback(
    async (token: string) => {
      try {
        window.localStorage.setItem(STORAGE_KEY, token);
      } catch {
        // quota / disabled — continue; token just won't persist.
      }
      await doSync(token, "connect");
    },
    [doSync],
  );

  const reSync = useCallback(async () => {
    const token = readStoredToken();
    if (token === null) {
      setSyncState({ state: "disconnected" });
      return;
    }
    await doSync(token, "resync");
  }, [doSync]);

  const disconnect = useCallback(() => {
    generation.current++;
    pending.current = null;
    forgetToken();
    setSyncState({ state: "disconnected" });
  }, []);

  return {
    state: syncState.state,
    detail: syncState,
    connect,
    reSync,
    disconnect,
  };
}
