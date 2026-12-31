import { useCallback, useState } from "react";
import {
  ORPHANED_CAP,
  SavePairError,
  useSaveBuild,
  useSavePair,
  type BuildPair,
  type BuildV6,
} from "@tarkov/data";
import { track } from "../../observability/track.js";

/** Why a build cannot be shared as it stands, or `null` when it can. */
export function shareBlockedReason(build: Pick<BuildV6, "orphaned">): string | null {
  return build.orphaned.length > ORPHANED_CAP
    ? "This build has too many parts that don't fit the gun. Dismiss them to share it."
    : null;
}

/** A link being made, or made. */
export interface ShareLink {
  /** The link, from a successful share until {@link reset}. */
  shareUrl: string | null;
  /** Whether the link reached the clipboard, which the browser may refuse. */
  copied: boolean;
  share: () => void;
  /** Drops the link: what it was made for has changed. */
  reset: () => void;
  isSaving: boolean;
  /** Why the last try made no link, or `null`. */
  failure: string | null;
  /** Why sharing is refused right now ({@link shareBlockedReason}), or `null`. */
  blocked: string | null;
}

/**
 * Stores `payload` with `save` and copies its link, which opens on this site at `path` and the id
 * it was given. `share()` sends what `payload` is on that render, stamped with the time.
 *
 * A build holding more orphaned ids than a saved build may carry is not sent: the orphans are
 * the saved build's own data, so the user dismisses them rather than the share dropping some.
 */
function useShareLink<T extends { createdAt: string }>(
  save: Pick<
    ReturnType<typeof useSaveBuild> | ReturnType<typeof useSavePair>,
    "isPending" | "error" | "reset"
  > & {
    mutate: (payload: T, options: { onSuccess: (saved: { id: string }) => void }) => void;
  },
  payload: T | null,
  path: string,
  blocked: string | null,
  onShared?: () => void,
): ShareLink {
  const [link, setLink] = useState<{ url: string; copied: boolean } | null>(null);
  const { reset: resetMutation, error } = save;

  function share() {
    if (payload === null || blocked !== null) return;
    save.mutate(
      { ...payload, createdAt: new Date().toISOString() },
      {
        onSuccess: ({ id }) => {
          onShared?.();
          // The SPA's own origin, so the link opens the page and not the Worker's JSON.
          const url = `${window.location.origin}${path}/${id}`;
          setLink({ url, copied: false });
          void navigator.clipboard.writeText(url).then(
            () => setLink({ url, copied: true }),
            () => {
              // Clipboard permission denied: the link is on screen to copy by hand.
            },
          );
        },
      },
    );
  }

  const reset = useCallback(() => {
    setLink(null);
    resetMutation();
  }, [resetMutation]);

  return {
    shareUrl: link?.url ?? null,
    copied: link?.copied ?? false,
    share,
    reset,
    isSaving: save.isPending,
    failure:
      error === null
        ? null
        : error instanceof SavePairError && error.status === 429
          ? "That's every link you can make today. Try again tomorrow."
          : "The link couldn't be made. Try again.",
    blocked,
  };
}

/** Shares a build (`toBuildPayload`); `null` while there is none. */
export function useShareBuild({ build }: { build: BuildV6 | null }): ShareLink {
  const blocked = build === null ? null : shareBlockedReason(build);
  return useShareLink(useSaveBuild(), build, "/builder", blocked, () => track("build_shared"));
}

/** Shares a comparison; `null` while either side is empty. */
export function useSharePair(pair: BuildPair | null): ShareLink {
  const blocked = [pair?.left, pair?.right]
    .map((side) => (side && "orphaned" in side ? shareBlockedReason(side) : null))
    .find((reason) => reason !== null);
  return useShareLink(useSavePair(), pair, "/builder/compare", blocked ?? null);
}
