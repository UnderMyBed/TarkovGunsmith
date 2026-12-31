import { useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  LoadBuildError,
  itemAvailability,
  loadSavedBuild,
  useBuilderSnapshot,
  useLoadBuild,
  usePlayerProfile,
  visibleSlots,
  type BuildV6,
} from "@tarkov/data";
import { Button, Skeleton, buttonVariants, cn } from "@tarkov/ui";
import { useTrackOnce } from "../../observability/track-hooks.js";
import { createBuild } from "../builds/saved-builds.js";
import { dataDate } from "../nav/data-date.js";
import { PAGE } from "../nav/page.js";
import { ProfileNotice } from "../profile/profile-notice.js";
import { authorsProfile, profileText } from "../profile/profile-text.js";
import { AREAS, areaOf } from "./bench/areas.js";
import { benchStats, priceStat } from "./bench/bench-stats.js";
import { BuildPicture } from "./bench/build-picture.js";
import { PartPicture } from "./bench/part-picture.js";
import { COLUMNS } from "./bench/parts-board.js";
import { closestPicture } from "./bench/picture.js";
import { MoreStats, StatRow } from "./bench/stat-row.js";
import type { BenchParts } from "./bench/swap-options.js";
import { WarningBar } from "./bench/warning-bar.js";
import { benchWarnings, lacksBarrel } from "./bench/warnings.js";
import { buyLine, type Buyer } from "./bench/where-to-buy.js";
import { coversOf } from "./build-price.js";
import { GameDataErrorCard } from "./game-data-error.js";
import { PricesLine } from "./prices-line.js";
import { QuestNameProvider, useQuestName } from "./quest-names.js";
import { useBuilderState, type UseBuilderStateResult } from "./useBuilderState.js";

const HEADING = "text-[27px] font-bold leading-[1.15]";

/** `/builder/:id`: a build someone shared, to look at. Saving a copy is what makes it editable. */
export function SharedBuildPage({ id }: { id: string }) {
  const query = useLoadBuild(id);
  // A shared build is read against the game data before it is shown: any version is brought to the
  // current one, and a part not on the gun moves to `orphaned`.
  const snapshot = useBuilderSnapshot();
  const build = useMemo(
    () => (query.data && snapshot.data ? loadSavedBuild(query.data, snapshot.data) : null),
    [query.data, snapshot.data],
  );
  useTrackOnce(build !== null, "build_loaded", { source: "link" });

  if (build !== null) {
    return (
      <QuestNameProvider>
        <SharedBuild build={build} />
      </QuestNameProvider>
    );
  }
  if (query.error) {
    return <LoadError error={query.error} id={id} onRetry={() => void query.refetch()} />;
  }
  return (
    <div className={PAGE}>
      {snapshot.error ? (
        // The build itself may have loaded; it can't be shown without the data it is read against.
        <GameDataErrorCard error={snapshot.error} onRetry={() => void snapshot.refetch()} />
      ) : (
        <div role="status" aria-busy="true" aria-label="Loading the build">
          <Skeleton rows={6} height="4rem" />
        </div>
      )}
    </div>
  );
}

function SharedBuild({ build }: { build: BuildV6 }) {
  const navigate = useNavigate();
  const { profile, hasProfile } = usePlayerProfile();
  const { profileSnapshot } = build;
  const author = useMemo(
    () => (profileSnapshot === undefined ? null : authorsProfile(profileSnapshot)),
    [profileSnapshot],
  );
  // Checked against the reader's profile, or the author's when the reader has none.
  const gate = hasProfile ? profile : (author?.gate ?? null);
  const builder = useBuilderState({
    initial: { build, locked: [], aside: [], bought: null },
    gate,
    buildName: build.name ?? "",
    buildDescription: build.description ?? "",
    embedProfileOnSave: false,
  });
  const [refused, setRefused] = useState(false);
  // This page stays up while the editor loads, and a second press there is not a second copy.
  const copied = useRef(false);
  const { selectedWeapon: weapon, bench, attachedCount } = builder;
  const name = build.name || (weapon ? `${weapon.shortName} build` : "Shared build");

  const saveCopy = () => {
    if (copied.current) return;
    const id = createBuild({
      weaponId: build.weaponId,
      attachments: build.attachments,
      orphaned: build.orphaned,
      name: build.name ?? "",
      description: build.description ?? "",
    });
    setRefused(id === null);
    if (id === null) return;
    copied.current = true;
    void navigate({ to: "/builds/$id", params: { id } });
  };

  return (
    <div className={PAGE}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className={cn(HEADING, "break-words")}>{name}</h1>
          <p className="mt-1 text-sm text-[var(--color-muted-foreground)]">
            Shared build{weapon && `, ${attachedCount} ${attachedCount === 1 ? "part" : "parts"}`}
          </p>
        </div>
        {weapon && (
          <div className="flex flex-wrap items-center gap-2">
            <CopyLink />
            <Button className="h-11" onClick={saveCopy}>
              Save a copy to edit
            </Button>
          </div>
        )}
      </div>
      {build.description && (
        <p className="max-w-[75ch] whitespace-pre-line break-words text-sm text-[var(--color-foreground-2)]">
          {build.description}
        </p>
      )}
      {refused && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          This browser didn&apos;t let us save a copy. Its storage is full or turned off.
        </p>
      )}
      {builder.weaponGone ? (
        <p className="rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-card)] px-4 py-10 text-center text-sm">
          This build&apos;s gun is no longer in the game.
        </p>
      ) : bench ? (
        <SharedBench
          builder={builder}
          bench={bench}
          who={hasProfile || author === null ? "you" : "author"}
        />
      ) : (
        <Skeleton rows={6} height="4rem" />
      )}
      <footer className="text-13 text-[var(--color-muted-foreground)]">
        <p>
          {hasProfile
            ? `Prices are the cheapest you can get at ${profileText(profile)}.`
            : author !== null
              ? `Prices are the cheapest at ${author.text}, as the author had when sharing.`
              : "Prices are the cheapest with everything unlocked."}
          {builder.dataAsOf !== null && ` Data from tarkov.dev, ${dataDate(builder.dataAsOf)}.`}
        </p>
        <PricesLine prices={builder.prices} />
      </footer>
    </div>
  );
}

/** The build on the bench with nothing to change: picture, stats, problems and every part. */
function SharedBench({
  builder,
  bench,
  who,
}: {
  builder: UseBuilderStateResult;
  bench: BenchParts;
  /** Whose profile the build is checked against. */
  who: Buyer;
}) {
  const questName = useQuestName();
  const { weapon, tree, parts } = bench;
  const { resolved, spec, gate, weaponPresets, availabilityById, attachedCount } = builder;
  if (resolved === null || spec === null) return null;
  const { attachments } = resolved;
  const nameOf = (id: string) =>
    id === weapon.id ? weapon.shortName : (parts.get(id)?.shortName ?? id);
  const stats = [
    ...benchStats(spec, builder.defaultSpec, lacksBarrel(tree, attachments, weaponPresets)),
    priceStat(builder.benchPrice, builder.prices, attachedCount, nameOf, who),
  ];
  const pricesIn = builder.prices.state === "ready" ? builder.benchPrice : null;
  const warnings = benchWarnings({
    weapon,
    tree,
    resolved,
    orphaned: builder.orphaned,
    bench: pricesIn,
    who,
    gate: who === "you" ? gate : null,
    availabilityOf: (id) =>
      availabilityById.get(id) ?? itemAvailability(parts.get(id) ?? weapon, gate),
    nameOf,
    partName: (id) => parts.get(id)?.shortName,
    questName,
  }).map((w) => ({ ...w, action: null }));
  // Copies that come with the gun, bought the way the price has it, are not bought apart.
  const withGun = new Map(
    pricesIn === null ? [] : coversOf(pricesIn.price, weaponPresets).entries(),
  );
  const fitted = visibleSlots(tree, attachments).flatMap((slot) => {
    const itemId = attachments[slot.path];
    if (itemId === undefined) return [];
    const left = withGun.get(itemId) ?? 0;
    withGun.set(itemId, left - 1);
    return [{ path: slot.path, itemId, area: areaOf(slot.path), included: left > 0 }];
  });

  return (
    <div className="@container overflow-clip rounded-[var(--radius-panel)] bg-[var(--color-bench)]">
      <BuildPicture
        weapon={weapon}
        picture={closestPicture(weapon, weaponPresets, attachments)}
        parts={attachedCount}
        whose="its"
      />
      <StatRow stats={stats} />
      <div className="border-t border-[var(--color-border)] bg-[var(--color-muted)] px-4 py-1.5">
        <MoreStats spec={spec} magazine={builder.magazine} />
      </div>
      <WarningBar warnings={warnings} onAct={() => undefined} />
      <ProfileNotice className="rounded-none">
        Can you buy all of this? Set your level and we&apos;ll mark what&apos;s locked.
      </ProfileNotice>
      <section
        aria-label="All parts"
        className="grid gap-x-3 gap-y-3.5 px-4 pb-4 pt-3.5 text-[var(--color-bench-ink)] @min-[34rem]:grid-cols-2 @min-[54rem]:grid-cols-4"
      >
        {COLUMNS.map((column) => {
          const areas = AREAS.filter(
            (area) => column.includes(area) && fitted.some((f) => f.area === area),
          );
          return areas.length === 0 ? null : (
            <div key={column[0]} className="grid min-w-0 content-start gap-3.5">
              {areas.map((area) => (
                <section key={area} aria-label={area}>
                  <h2 className="mb-1.5 text-sm font-semibold">{area}</h2>
                  <ul className="grid gap-1">
                    {fitted
                      .filter((f) => f.area === area)
                      .map(({ path, itemId, included }) => {
                        const a = availabilityById.get(itemId) ?? null;
                        return (
                          <li
                            key={path}
                            title={parts.get(itemId)?.name}
                            className="flex min-h-12 items-center gap-2 rounded-[var(--radius)] bg-[var(--color-bench-card)] py-[3px] pl-1 pr-2"
                          >
                            <PartPicture itemId={itemId} className="h-10 w-10" />
                            <span className="min-w-0 flex-1 leading-tight">
                              <span className="block truncate text-sm font-semibold">
                                {nameOf(itemId)}
                              </span>
                              <span
                                className={cn(
                                  "block text-12",
                                  a?.available === false && !included
                                    ? "text-[var(--color-bench-bad)]"
                                    : "text-[var(--color-bench-ink-2)]",
                                )}
                              >
                                {included ? "Comes with the gun" : buyLine(a, questName)}
                              </span>
                            </span>
                          </li>
                        );
                      })}
                  </ul>
                </section>
              ))}
            </div>
          );
        })}
      </section>
    </div>
  );
}

/** Copies this page's address, or shows it when the browser refuses the clipboard. */
function CopyLink() {
  const [copied, setCopied] = useState<"yes" | "refused" | null>(null);
  const url = window.location.origin + window.location.pathname;
  return (
    <>
      <span
        role="status"
        className={copied === null ? "sr-only" : "text-13 text-[var(--color-muted-foreground)]"}
      >
        {copied === "yes" && "Link copied"}
        {copied === "refused" && url}
      </span>
      <Button
        variant="secondary"
        className="h-11"
        onClick={() => {
          void navigator.clipboard.writeText(url).then(
            () => setCopied("yes"),
            () => setCopied("refused"),
          );
        }}
      >
        Copy link
      </Button>
    </>
  );
}

function LoadError({ error, id, onRetry }: { error: Error; id: string; onRetry: () => void }) {
  const code = error instanceof LoadBuildError ? error.code : "unreachable";
  const [title, body] = {
    "invalid-id": ["This isn’t a build link", `“${id}” can’t be a build’s id. Check the link.`],
    "not-found": [
      "Build not found",
      "This build doesn’t exist. Links made before builds were kept for good may have expired.",
    ],
    "invalid-schema": [
      "This build can’t be read",
      "It may have been made by a newer version of the site. Reload the page to try again.",
    ],
    unreachable: ["The build didn’t load", "Check your connection and try again."],
  }[code];
  return (
    <div className={PAGE}>
      <h1 className={HEADING}>{title}</h1>
      <p className="max-w-[60ch] text-sm text-[var(--color-foreground-2)]">{body}</p>
      <p className="flex gap-2">
        {code === "unreachable" && (
          <Button className="h-11" onClick={onRetry}>
            Try again
          </Button>
        )}
        <Link to="/builds" className={cn(buttonVariants({ variant: "secondary" }), "h-11")}>
          Go to your builds
        </Link>
      </p>
    </div>
  );
}
