import { useCallback, useState } from "react";
import { useSaveBuild, ORPHANED_CAP, type BuildV6 } from "@tarkov/data";
import { track } from "../../observability/track.js";

/** Why a build cannot be shared as it stands, or `null` when it can. */
export function shareBlockedReason(build: Pick<BuildV6, "orphaned">): string | null {
  return build.orphaned.length > ORPHANED_CAP
    ? "This build has too many parts that don't fit the gun. Dismiss them to share it."
    : null;
}

export interface UseShareBuildArgs {
  /** The build to share (`toBuildPayload`), or `null` when no weapon is selected. */
  build: BuildV6 | null;
}

export interface UseShareBuildResult {
  /** The link, from a successful share until {@link reset}. */
  shareUrl: string | null;
  /** Whether the link reached the clipboard, which the browser may refuse. */
  copied: boolean;
  share: () => void;
  /** Drops the link: the build it was made for has changed. */
  reset: () => void;
  isSaving: boolean;
  saveFailed: boolean;
  /** Why sharing is refused right now ({@link shareBlockedReason}), or `null`. */
  blocked: string | null;
}

/**
 * POSTs the current build to the builds-api and copies the resulting link to the clipboard.
 * `share()` reads `args` fresh on every call (it's a plain function, not memoized), and stamps
 * the build with the time it is shared.
 *
 * A build holding more orphaned ids than a saved build may carry is not sent: the orphans are
 * the saved build's own data, so the user dismisses them rather than the share dropping some.
 */
export function useShareBuild(args: UseShareBuildArgs): UseShareBuildResult {
  const saveMutation = useSaveBuild();
  const [link, setLink] = useState<{ url: string; copied: boolean } | null>(null);
  const blocked = args.build === null ? null : shareBlockedReason(args.build);
  const { reset: resetMutation } = saveMutation;

  function share() {
    if (args.build === null || blocked !== null) return;
    saveMutation.mutate(
      { ...args.build, createdAt: new Date().toISOString() },
      {
        onSuccess: (result) => {
          track("build_shared");
          // The SPA's own origin, so the link opens /builder/$id and not the Worker's JSON.
          const url = `${window.location.origin}/builder/${result.id}`;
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
    isSaving: saveMutation.isPending,
    saveFailed: Boolean(saveMutation.error),
    blocked,
  };
}
