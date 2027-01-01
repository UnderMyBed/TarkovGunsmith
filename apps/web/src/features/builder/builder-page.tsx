import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { presetAvailability, toBuildPayload, usePlayerProfile } from "@tarkov/data";
import { Button, Skeleton } from "@tarkov/ui";
import { ProfileNotice } from "../profile/profile-notice.js";
import { createBuild, saveEdit, type BuildEdit } from "../builds/saved-builds.js";
import { PAGE } from "../nav/page.js";
import { Bench } from "./bench/bench.js";
import { BuildHeading } from "./bench/build-heading.js";
import { ShareDialog } from "./bench/share-dialog.js";
import { writeSides, type CompareSide } from "./compare/compare-sides.js";
import { PresetSelect } from "./preset-select.js";
import { QuestNameProvider } from "./quest-names.js";
import { useBuilderState, type OpenedBuild } from "./useBuilderState.js";
import { useSaveMetadata } from "./useSaveMetadata.js";
import { useShareBuild } from "./useShareBuild.js";

/** The heading's buttons, tall enough to tap. */
const ACTION = "h-11 px-3 sm:px-4";

/**
 * The editor of one of the player's builds: its heading and its {@link Bench}. Composition only:
 * the build lives in `useBuilderState`, its name and notes in `useSaveMetadata`, and sharing in
 * `useShareBuild`. Every edit is saved under `id` as it is made; opening the page writes nothing.
 */
export function BuilderPage({ id, initial }: { id: string; initial: OpenedBuild }) {
  const { gate } = usePlayerProfile();
  const saveMeta = useSaveMetadata(initial.build.name, initial.build.description);
  const builder = useBuilderState({
    initial,
    gate,
    buildName: saveMeta.buildName,
    buildDescription: saveMeta.buildDescription,
    embedProfileOnSave: saveMeta.embedProfileOnSave,
  });
  const kept = useSaveEdits(id, {
    weaponId: builder.weaponId,
    attachments: builder.attachments,
    orphaned: builder.orphaned,
    name: saveMeta.buildName,
    description: saveMeta.buildDescription,
    locked: builder.locked,
    aside: builder.aside,
    bought: builder.bought,
  });
  const shareBuild = useShareBuild({ build: builder.selectedWeapon ? builder.currentBuild : null });
  const [sharing, setSharing] = useState(false);
  const [undone, setUndone] = useState("");
  const weapon = builder.selectedWeapon;
  const navigate = useNavigate();
  const compareWith = (right: CompareSide | null) => {
    // A build this browser refused to save is not in the saved one.
    writeSides({ left: kept ? { saved: id } : { build: builder.currentBuild }, right });
    void navigate({ to: "/builder/compare" });
  };

  const openNew = (attachments: Readonly<Record<string, string>>, name: string) => {
    const made = createBuild({ weaponId: builder.weaponId, attachments, name });
    if (made !== null) void navigate({ to: "/builds/$id", params: { id: made } });
    return made !== null;
  };

  return (
    <QuestNameProvider>
      <div className={PAGE}>
        {!kept && (
          <p
            role="alert"
            className="rounded-[var(--radius-panel)] border border-[var(--color-destructive)] bg-[var(--color-card)] px-4 py-3 text-sm"
          >
            Your changes aren&apos;t being saved: this browser&apos;s storage is full or turned off.
            Share the build to keep it.
          </p>
        )}
        {builder.weaponGone && (
          <section className="rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-card)] px-4 py-10 text-center">
            <h1 className="text-base font-bold">{saveMeta.buildName || "This build"}</h1>
            <p className="mt-1 text-sm">This build&apos;s gun is no longer in the game.</p>
          </section>
        )}
        {weapon && (
          <>
            <BuildHeading
              name={saveMeta.buildName}
              fallback={`${weapon.shortName} build`}
              onRename={saveMeta.setBuildName}
              beside={
                builder.bench && (
                  <PresetSelect
                    presets={builder.weaponPresets}
                    tree={builder.bench.tree}
                    known={builder.bench.parts}
                    attachments={builder.attachments}
                    getAvailability={(id) => {
                      const preset = builder.weaponPresets.find((p) => p.id === id);
                      return preset ? presetAvailability(preset, gate) : null;
                    }}
                    onApply={builder.applyPreset}
                  />
                )
              }
            >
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
              <Button variant="secondary" className={ACTION} onClick={() => compareWith(null)}>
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
            <ProfileNotice />
            {builder.bench && builder.spec ? (
              <Bench
                builder={builder}
                bench={builder.bench}
                spec={builder.spec}
                onNewBuild={openNew}
                onCompare={(attachments, name) =>
                  compareWith({
                    build: toBuildPayload(
                      { weaponId: weapon.id, attachments, orphaned: [] },
                      { name },
                    ),
                  })
                }
              />
            ) : builder.tree.error ? (
              <p role="alert" className="text-sm text-[var(--color-destructive)]">
                This gun&apos;s slots didn&apos;t load: {builder.tree.error.message}
              </p>
            ) : (
              <Skeleton rows={8} height="2.5rem" />
            )}
          </>
        )}
      </div>
      <ShareDialog
        open={sharing}
        onClose={() => setSharing(false)}
        meta={saveMeta}
        share={shareBuild}
        canAttachProfile={gate !== null}
      />
    </QuestNameProvider>
  );
}

/**
 * Saves the build whenever it differs from what is stored. The build the page opened with counts
 * as stored, so opening one writes nothing. `false` once the browser has refused a save, until it
 * takes one.
 */
function useSaveEdits(id: string, edit: BuildEdit): boolean {
  // The build as one string: the effect below runs when it changes, and writes it as it was.
  const serialized = JSON.stringify(edit);
  const written = useRef(serialized);
  const [kept, setKept] = useState(true);
  useEffect(() => {
    if (written.current === serialized) return;
    written.current = serialized;
    setKept(saveEdit(id, JSON.parse(serialized) as BuildEdit));
  }, [id, serialized]);
  return kept;
}
