import { useEffect, useRef, useState } from "react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { presetAvailability, toBuildPayload, usePlayerProfile } from "@tarkov/data";
import { Button, Skeleton, cn, focusRing } from "@tarkov/ui";
import { ProfileNotice } from "../profile/profile-notice.js";
import { createBuild, saveEdit, type BuildEdit } from "../builds/saved-builds.js";
import { dataDate } from "../nav/data-date.js";
import { PAGE } from "../nav/page.js";
import { AutoPage, type AutoPageProps } from "./auto-build/auto-page.js";
import { headlineOf } from "./auto-build/auto-text.js";
import { useAutoOptions } from "./auto-build/use-auto-options.js";
import { Bench } from "./bench/bench.js";
import { BuildHeading } from "./bench/build-heading.js";
import { ShareDialog } from "./bench/share-dialog.js";
import { writeSides, type CompareSide } from "./compare/compare-sides.js";
import { PricesLine } from "./prices-line.js";
import { PresetSelect } from "./preset-select.js";
import { QuestNameProvider } from "./quest-names.js";
import {
  useBuilderState,
  type OpenedBuild,
  type UseBuilderStateResult,
} from "./useBuilderState.js";
import { useSaveMetadata } from "./useSaveMetadata.js";
import { useShareBuild } from "./useShareBuild.js";

/** The heading's buttons, tall enough to tap. */
const ACTION = "h-11 px-1.5 sm:px-4";

/**
 * The editor of one of the player's builds: its {@link Bench} or, with `auto`, its
 * {@link AutoPage}, over one heading. Composition only:
 * the build lives in `useBuilderState`, its name and notes in `useSaveMetadata`, and sharing in
 * `useShareBuild`. Every edit is saved under `id` as it is made; opening the page writes nothing.
 */
export function BuilderPage({
  id,
  initial,
  auto,
  quest,
}: {
  id: string;
  initial: OpenedBuild;
  auto: boolean;
  /** The quest to open the Quest check at, by `normalizedName`. */
  quest?: string | undefined;
}) {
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
  /** The build as Auto build left it, until anything about it changes: Undo takes back just that. */
  const [applied, setApplied] = useState<UseBuilderStateResult["workbench"] | null>(null);
  if (applied !== null && applied !== builder.workbench) setApplied(null);
  const weapon = builder.selectedWeapon;
  const navigate = useNavigate();
  const compareWith = (right: CompareSide | null) => {
    // A build this browser refused to save is not in the saved one.
    writeSides({ left: kept ? { saved: id } : { build: builder.currentBuild }, right });
    void navigate({ to: "/builder/compare" });
  };

  const router = useRouter();
  const openedHere = useRef(false);
  const openAuto = () => {
    openedHere.current = true;
    setApplied(null);
    setUndone("");
    void navigate({ to: "/builds/$id", params: { id }, search: { view: "auto" } });
  };
  const closeAuto = () => {
    // A step back when that is where the build is, so the browser's own Back never repeats it.
    if (openedHere.current) router.history.back();
    else void navigate({ to: "/builds/$id", params: { id }, replace: true });
    openedHere.current = false;
  };
  const autoHeading = useRef<HTMLHeadingElement>(null);
  const autoButton = useRef<HTMLButtonElement>(null);
  const shown = useRef(auto);
  useEffect(() => {
    if (shown.current === auto) return;
    shown.current = auto;
    (auto ? autoHeading : autoButton).current?.focus();
  }, [auto]);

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
            {auto ? (
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
                <Button variant="secondary" className="h-11" onClick={closeAuto}>
                  Back to the build
                </Button>
                <h1
                  ref={autoHeading}
                  tabIndex={-1}
                  className={cn(
                    "min-w-0 break-words rounded-[var(--radius)] text-22 font-bold leading-[1.15] max-sm:text-20",
                    focusRing,
                  )}
                >
                  Auto build{" "}
                  <span className="max-sm:sr-only">
                    for {saveMeta.buildName || `${weapon.shortName} build`}
                  </span>
                </h1>
              </div>
            ) : (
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
                  variant="secondary"
                  className={ACTION}
                  onClick={() => {
                    shareBuild.reset();
                    setSharing(true);
                  }}
                >
                  Share
                </Button>
                <Button ref={autoButton} className={ACTION} onClick={openAuto}>
                  Auto build
                </Button>
              </BuildHeading>
            )}
            <p
              role="status"
              className={
                applied !== null && !auto ? "text-sm text-[var(--color-primary-text)]" : "sr-only"
              }
            >
              {applied !== null && !auto
                ? "Your build is now the one you picked. Undo takes it back."
                : undone}
            </p>
            <ProfileNotice />
            {builder.bench && builder.spec ? (
              <Views
                id={id}
                auto={auto}
                quest={quest}
                onUse={(attachments) => {
                  setApplied(builder.dispatch({ type: "replaceAll", attachments }));
                  closeAuto();
                }}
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
 * The bench, or Auto build. What is asked of Auto build lives here, above both, so a trip to the
 * build and back keeps what was found.
 */
function Views({
  id,
  auto,
  quest,
  ...props
}: Omit<AutoPageProps, "auto"> & { id: string; auto: boolean; quest: string | undefined }) {
  const { builder, bench, spec, onNewBuild } = props;
  const state = useAutoOptions(builder, bench, auto, id);
  // Back from Auto build, the build is what the player wants to see.
  const [hasBeenAuto, setHasBeenAuto] = useState(auto);
  if (auto && !hasBeenAuto) setHasBeenAuto(true);
  return (
    <>
      {/* Here before Auto build opens, so its first line is a change a screen reader says. */}
      <p role="status" className="sr-only">
        {auto && headlineOf(state.run, state.curve)}
      </p>
      {auto ? (
        <AutoPage {...props} auto={state} />
      ) : (
        <Bench
          builder={builder}
          bench={bench}
          spec={spec}
          startQuest={hasBeenAuto ? undefined : quest}
          onNewBuild={onNewBuild}
        />
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {builder.dataAsOf !== null && (
          <p className="text-11 text-[var(--color-muted-foreground)]">
            Data as of <time dateTime={builder.dataAsOf}>{dataDate(builder.dataAsOf)}</time>
          </p>
        )}
        <PricesLine prices={builder.prices} />
      </div>
    </>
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
