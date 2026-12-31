// apps/web/src/features/builder/builder-page.tsx
import { Link, useNavigate } from "@tanstack/react-router";
import type React from "react";
import { useEffect, useId, useRef, useState } from "react";
import { useProgression, useTasks, type BuildPrice, type BuildV6 } from "@tarkov/data";
import { Button, Skeleton, focusRing } from "@tarkov/ui";
import { useWorkbenchChrome } from "../../site-chrome.js";
import { withModeTracking } from "../../observability/track-hooks.js";
import { adaptWeapon } from "../data-adapters/adapters.js";
import { Bench } from "./bench/bench.js";
import { BuildHeading } from "./bench/build-heading.js";
import { ShareDialog } from "./bench/share-dialog.js";
import { writeDraft, type DraftBuild } from "./build-draft.js";
import { CompareFromBuildDialog } from "./compare/compare-from-build-dialog.js";
import { ModeSwitch } from "./mode-switch.js";
import { OptimizeWorkbench } from "./optimize/optimize-workbench.js";
import { ProgressionPanel, ProgressionStatus } from "./progression-panel.js";
import { QuestNameProvider } from "./quest-names.js";
import { SnapshotBanner } from "./snapshot-banner.js";
import { applySyncedProfile } from "./synced-profile.js";
import { UpstreamDriftBanner } from "./upstream-drift-banner.js";
import { useBuilderState } from "./useBuilderState.js";
import { useCompareHandoff } from "./useCompareHandoff.js";
import { useSaveMetadata } from "./useSaveMetadata.js";
import { useShareBuild } from "./useShareBuild.js";
import { useTarkovTrackerSync } from "./useTarkovTrackerSync.js";
import { WeaponPicker } from "./weapon-picker.js";
import { WorkbenchBar } from "./workbench-bar.js";

export interface BuilderPageProps {
  /**
   * A saved build to open, already through `loadSavedBuild` (current version, every attachment
   * on the weapon). Its name, description and embedded profile seed the page too.
   */
  initialBuild?: BuildV6;
  notice?: React.ReactNode;
  view?: "editor" | "optimize";
  /**
   * Where the build is kept across reloads (`build-draft.ts`). Written on the first edit and
   * every one after; opening the page writes nothing. Omitted, nothing is kept.
   */
  draftKey?: string;
  /** Called after an edit has been written to {@link draftKey}. */
  onDraftWritten?: () => void;
  /** Offered as "New build": discards this build and starts an empty one. */
  onNewBuild?: () => void;
}

/** The heading's buttons, tall enough to tap. */
const ACTION = "h-11 px-3 sm:px-4";

/**
 * The `/builder` page, and the editor of a shared build at `/builder/$id`: the top bar, the
 * build's heading and its {@link Bench}, or the optimizer over them. Composition only: the build
 * lives in `useBuilderState`, save metadata in `useSaveMetadata`, sharing in `useShareBuild`, and
 * the handoff to Compare in `useCompareHandoff`.
 *
 * It lives here rather than in a route file because two routes render it. The router's code
 * splitting can only move a route's component to its own chunk when nothing else imports it from
 * that file.
 */
export function BuilderPage({
  initialBuild,
  notice,
  view = "editor",
  draftKey,
  onDraftWritten,
  onNewBuild,
}: BuilderPageProps = {}) {
  const navigate = useNavigate();
  useWorkbenchChrome();

  // Every mode change this tab makes goes through these setters, so each sends mode_changed;
  // a change mirrored from another tab does not.
  const progression = withModeTracking(useProgression());
  const { profile, setProfile, mode } = progression;
  const tasks = useTasks();
  const sync = useTarkovTrackerSync({
    profile,
    onChange: (next, cause) => applySyncedProfile(progression, next, cause),
    tasks: tasks.data,
    tasksError: tasks.error,
  });

  const saveMeta = useSaveMetadata(initialBuild?.name, initialBuild?.description);

  const builder = useBuilderState({
    initialBuild,
    profile,
    mode,
    buildName: saveMeta.buildName,
    buildDescription: saveMeta.buildDescription,
    embedProfileOnSave: saveMeta.embedProfileOnSave,
  });

  useDraftWriter(
    draftKey,
    {
      weaponId: builder.weaponId,
      attachments: builder.attachments,
      orphaned: builder.orphaned,
      name: saveMeta.buildName,
      description: saveMeta.buildDescription,
    },
    onDraftWritten,
  );

  const weaponPresets = builder.weaponPresets;
  const nameOf = (id: string): string =>
    id === builder.selectedWeapon?.id
      ? builder.selectedWeapon.name
      : (builder.modNamesById[id] ?? id);
  const boughtAsOf = (price: BuildPrice | null) =>
    price !== null && price.status !== "unobtainable" && price.presetId !== null
      ? (weaponPresets.find((p) => p.id === price.presetId)?.shortName ?? price.presetId)
      : null;

  const shareBuild = useShareBuild({
    build: builder.selectedWeapon ? builder.currentBuild : null,
  });

  const compareHandoff = useCompareHandoff({
    build: builder.currentBuild,
    gate: builder.gate,
  });

  const handleOpenOptimizer = () =>
    void navigate({ to: ".", search: (s) => ({ ...s, view: "optimize" as const }) });
  const handleExitOptimizer = () =>
    void navigate({ to: ".", search: (s) => ({ ...s, view: "editor" as const }) });
  const [progressionOpen, setProgressionOpen] = useState(false);
  const busyNoteId = useId();
  const busyId = sync.state === "syncing" ? busyNoteId : undefined;
  const openProgression = () => setProgressionOpen(true);

  const weapon = builder.selectedWeapon;
  const [sharing, setSharing] = useState(false);
  const [undone, setUndone] = useState("");
  const [confirmingNew, setConfirmingNew] = useState(false);

  const optimizing =
    view === "optimize" && weapon && builder.tree.data && builder.spec
      ? { weapon, tree: builder.tree.data, spec: builder.spec }
      : null;
  const progressionStatus = (
    <ProgressionStatus
      progression={progression}
      sync={sync}
      onOpenPanel={openProgression}
      busyId={busyId}
    />
  );

  return (
    <QuestNameProvider>
      <WorkbenchBar
        picker={
          <WeaponPicker
            isLoading={builder.isLoading}
            weaponOptions={builder.weaponOptions}
            weaponId={builder.weaponId}
            onWeaponChange={builder.handleWeaponChange}
            mode={mode}
          />
        }
        modeSwitch={
          <ModeSwitch
            progression={progression}
            onOpenPanel={openProgression}
            busyId={busyId}
            className="max-sm:grid max-sm:w-full max-sm:grid-cols-2"
          />
        }
      />
      <ProgressionPanel
        open={progressionOpen}
        onClose={() => setProgressionOpen(false)}
        progression={progression}
        sync={sync}
        busyId={busyId}
      />
      <CompareFromBuildDialog
        open={compareHandoff.isOpen}
        onClose={compareHandoff.close}
        onConfirm={(result) => {
          builder.commit();
          compareHandoff.confirm(result);
        }}
      />

      {optimizing ? (
        <OptimizeWorkbench
          // A new weapon starts a new session: no pin outlives the slots it names.
          key={builder.weaponId}
          weapon={adaptWeapon(optimizing.weapon)}
          weaponItem={optimizing.weapon}
          slotTree={optimizing.tree}
          parts={builder.parts}
          gate={builder.gate}
          presets={weaponPresets}
          prices={builder.prices}
          sync={sync}
          currentBuild={builder.currentBuild}
          currentSpec={optimizing.spec}
          stockSpec={builder.stockSpec}
          currentPrice={builder.buildPrice}
          boughtAsOf={boughtAsOf}
          nameOf={nameOf}
          status={progressionStatus}
          onEditProfile={openProgression}
          // As the mode switch's "My progression…": straight back to a stored profile, the
          // panel only when there is none to switch to.
          onUseProgression={() =>
            progression.hasProfile ? progression.setMode("progression") : openProgression()
          }
          onApply={(build) => {
            builder.acceptOptimized(build.attachments);
            handleExitOptimizer();
          }}
          onClose={handleExitOptimizer}
        />
      ) : (
        <>
          <div className="mx-auto flex w-full max-w-[1520px] flex-col gap-4 px-4 pb-8 pt-[18px] sm:px-6 xl:px-8">
            {progressionStatus}
            {view === "editor" ? (
              <>
                {notice}
                {builder.upstreamDriftInfo && (
                  <UpstreamDriftBanner {...builder.upstreamDriftInfo} />
                )}
                <SnapshotBanner
                  snapshot={initialBuild?.profileSnapshot}
                  onUseSnapshot={setProfile}
                  mode={mode}
                />

                {builder.error && (
                  <p
                    role="alert"
                    className="rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-card)] px-4 py-3 text-sm text-[var(--color-destructive)]"
                  >
                    Failed to load data: {builder.error.message}
                  </p>
                )}

                {weapon ? (
                  <>
                    <BuildHeading
                      name={saveMeta.buildName}
                      fallback={`${weapon.shortName} build`}
                      onRename={saveMeta.setBuildName}
                    >
                      {onNewBuild && !confirmingNew && (
                        <Button
                          variant="ghost"
                          className={ACTION}
                          onClick={() => setConfirmingNew(true)}
                        >
                          New build
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        className={ACTION}
                        disabled={builder.undo === null}
                        onClick={() => {
                          builder.undo?.();
                          setUndone(`Change undone. ${builder.undoSteps - 1} left to undo.`);
                        }}
                      >
                        Undo
                      </Button>
                      <Button variant="secondary" className={ACTION} onClick={handleOpenOptimizer}>
                        Optimize
                      </Button>
                      <Button
                        variant="secondary"
                        className={`${ACTION} max-sm:hidden`}
                        onClick={compareHandoff.open}
                      >
                        Compare
                      </Button>
                      <Button
                        className={ACTION}
                        onClick={() => {
                          shareBuild.reset();
                          setSharing(true);
                        }}
                      >
                        Share
                      </Button>
                    </BuildHeading>
                    <p role="status" className="sr-only">
                      {undone}
                    </p>
                    {onNewBuild && confirmingNew && (
                      <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
                        <span>Discard this build and start a new one?</span>
                        <Button size="sm" variant="destructive" onClick={onNewBuild}>
                          Discard
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setConfirmingNew(false)}>
                          Keep this build
                        </Button>
                      </div>
                    )}
                    {builder.bench && builder.spec ? (
                      <Bench
                        key={builder.weaponId}
                        builder={builder}
                        bench={builder.bench}
                        spec={builder.spec}
                        mode={mode}
                      />
                    ) : builder.tree.error ? (
                      <p role="alert" className="text-sm text-[var(--color-destructive)]">
                        This gun's slots didn't load: {builder.tree.error.message}
                      </p>
                    ) : (
                      <Skeleton rows={8} height="2.5rem" />
                    )}
                  </>
                ) : (
                  <section
                    aria-label="Build"
                    className="rounded-[var(--radius-panel)] border border-dashed border-[var(--color-border-strong)] px-4 py-10 text-center"
                  >
                    <h1 className="text-base font-bold">No gun picked</h1>
                    <p className="mt-1 text-sm text-[var(--color-muted-foreground)]">
                      Pick one in the search above, or press{" "}
                      <kbd className="rounded-[var(--radius)] border border-[var(--color-border-strong)] px-1.5 font-mono text-12">
                        /
                      </kbd>{" "}
                      to jump to it.
                    </p>
                    <p className="mt-3 text-sm">
                      <Link
                        to="/builder/compare"
                        className={`underline underline-offset-4 hover:opacity-80 ${focusRing}`}
                      >
                        Compare two shared builds
                      </Link>
                    </p>
                  </section>
                )}
              </>
            ) : (
              <div className="rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-card)] p-4">
                <p className="text-sm">Pick a weapon above to optimize.</p>
                <Button className="mt-3" size="sm" onClick={handleExitOptimizer}>
                  ← Back to editor
                </Button>
              </div>
            )}
          </div>
        </>
      )}
      <ShareDialog
        open={sharing}
        onClose={() => setSharing(false)}
        meta={saveMeta}
        share={shareBuild}
        canAttachProfile={mode === "progression"}
        onShare={() => {
          builder.commit();
          shareBuild.share();
        }}
      />
    </QuestNameProvider>
  );
}

/**
 * Write the build to `key` whenever it differs from what is already there: the build the page
 * opened with counts as already there, so opening a page (a draft restored, a shared build
 * loaded, or a corrupt draft ignored) writes nothing, and a corrupt value is only replaced by
 * an edit.
 */
function useDraftWriter(
  key: string | undefined,
  draft: DraftBuild,
  onWritten: (() => void) | undefined,
): void {
  // The build as one string: the effect below runs when it changes, and writes it as it was.
  const serialized = JSON.stringify(draft);
  const written = useRef(serialized);
  useEffect(() => {
    if (key === undefined || written.current === serialized) return;
    written.current = serialized;
    writeDraft(key, JSON.parse(serialized) as DraftBuild);
    onWritten?.();
  }, [key, serialized, onWritten]);
}
