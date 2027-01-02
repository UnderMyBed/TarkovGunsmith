import { useCallback, useEffect, useRef, useState } from "react";
import {
  fetchProgression,
  hasHideout,
  mapHideout,
  mapProgression,
  NetworkError,
  RateLimitedError,
  readPlayerProfile,
  readQuestProgress,
  ShapeMismatchError,
  TokenInvalidError,
  type ImportedHideout,
  type ImportedProgress,
  type ImportQuest,
  type RawProgression,
  type SyncCause,
} from "@tarkov/data";
import { forgetToken, readStoredToken, storeToken } from "./tarkovtracker-token.js";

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
      /** How many stations it has built and whether it has items, or that they couldn't be read. */
      hideout: "none" | "failed" | { readonly stations: number; readonly items: boolean };
    }
  | { state: "error"; kind: SyncErrorKind; message: string };

export interface UseTarkovTrackerSyncArgs {
  /**
   * Called once an import succeeds, with what it says and what started it. It arrives some time
   * after it was asked for, so add it to the player's progress as stored by then.
   */
  onImport: (
    imported: ImportedProgress,
    cause: SyncCause,
    /** `null` when it has none, or the stations to read it against failed to load. */
    hideout: ImportedHideout | null,
  ) => void;
  /** Every quest an import is read against. */
  quests: readonly ImportQuest[] | undefined;
  /** The quest list's load error, if it failed: a waiting progression then fails too. */
  questsError?: Error | null;
  /** The stations an import's hideout is read against. */
  stations?: ImportedHideout["stations"] | undefined;
  /** Their load error, if they failed: the rest of a waiting progression is then imported. */
  stationsError?: Error | null;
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

  // A progression fetched before the data it is read against, waiting for it. Only the latest
  // sync's: a new sync and a disconnect both clear it.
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

  /** Imports a progression, or leaves it waiting for the data it is read against. */
  const settle = useCallback(
    (fetched: Fetched) => {
      const { raw, cause, hadProfile } = fetched;
      const { quests, questsError, stations, stationsError } = propsRef.current;
      if (quests === undefined && questsError) {
        failQuestList(questsError.message);
        return;
      }
      const withHideout = hasHideout(raw);
      if (quests === undefined || (withHideout && stations === undefined && !stationsError)) {
        pending.current = fetched;
        return;
      }
      pending.current = null;
      // The player removed their profile while this was on its way: it must not bring it back.
      if (hadProfile && !readPlayerProfile().hasProfile) {
        setSyncState(
          readStoredToken() === null ? { state: "disconnected" } : { state: "connected" },
        );
        return;
      }
      const imported = mapProgression(raw, quests);
      const hideout = withHideout && stations !== undefined ? mapHideout(raw, stations) : null;
      propsRef.current.onImport(imported, cause, hideout);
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
        hideout:
          hideout !== null
            ? {
                stations: Object.keys(hideout.levels).length,
                items: Object.keys(hideout.parts).length > 0,
              }
            : withHideout
              ? "failed"
              : "none",
      });
    },
    [failQuestList],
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
        settle({ raw, cause, hadProfile });
      } catch (err) {
        if (mine !== generation.current) return;
        pending.current = null;
        const classified = classifyError(err);
        if (classified.kind === "token-invalid") forgetToken();
        setSyncState({ state: "error", ...classified });
      }
    },
    [settle],
  );

  const { quests, questsError, stations, stationsError } = args;
  useEffect(() => {
    if (pending.current !== null) settle(pending.current);
  }, [quests, questsError, stations, stationsError, settle]);

  const connect = useCallback(
    async (token: string) => {
      storeToken(token);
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
