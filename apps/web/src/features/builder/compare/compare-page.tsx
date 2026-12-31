import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  CURRENT_PAIR_VERSION,
  loadSavedBuild,
  toBuildPayload,
  type BuildPair,
  type BuildV6,
  type PlayerProfile,
  type PriceGate,
} from "@tarkov/data";
import {
  Button,
  Dialog,
  DialogBody,
  DialogPanel,
  DialogTitle,
  Skeleton,
  cn,
  focusRing,
} from "@tarkov/ui";
import { useGameData, type GameData } from "../../builds/build-figures.js";
import { createBuild, useSavedBuilds, type SavedBuild } from "../../builds/saved-builds.js";
import { dataDate } from "../../nav/data-date.js";
import { PAGE } from "../../nav/page.js";
import { ProfileNotice } from "../../profile/profile-notice.js";
import { GameDataErrorCard } from "../game-data-error.js";
import { PricesLine } from "../prices-line.js";
import { QuestNameProvider, useQuestName } from "../quest-names.js";
import { AttachProfile, CopyLink, MakeLink } from "../share-link.js";
import { useSharedGate } from "../shared-gate.js";
import { useSharePair } from "../useShareBuild.js";
import { compared, problemsOf, type Compared } from "./compare-figures.js";
import { PartsPanel, StatsPanel, type Known } from "./compare-panels.js";
import type { CompareSide, CompareSides } from "./compare-sides.js";
import { SideCard } from "./side-card.js";
import { SidePicker } from "./side-picker.js";

type Which = keyof CompareSides;

/** What a shared comparison says besides its two builds. */
export interface SharedComparison {
  readonly name?: string | undefined;
  readonly description?: string | undefined;
  /** The profile its author attached. */
  readonly profile?: PlayerProfile | undefined;
}

export interface ComparePageProps {
  sides: CompareSides;
  /** Another build was picked for a side. */
  onChange: (sides: CompareSides) => void;
  /** Set on a comparison opened from its link. */
  shared?: SharedComparison;
}

/** Two builds side by side, to look at: their stats, and the parts that differ. */
export function ComparePage(props: ComparePageProps) {
  const { game, error, retry } = useGameData();
  return (
    <QuestNameProvider>
      <div className={PAGE}>
        {game !== null ? (
          <Comparison {...props} game={game} />
        ) : (
          <>
            <h1 className="text-[27px] font-bold leading-[1.15]">Compare builds</h1>
            {error !== null ? (
              <GameDataErrorCard error={error} onRetry={retry} />
            ) : (
              <div role="status" aria-busy="true" aria-label="Loading the builds">
                <Skeleton rows={6} height="4rem" />
              </div>
            )}
          </>
        )}
      </div>
    </QuestNameProvider>
  );
}

const isKnown = (side: Compared | null): side is Known => side !== null && side.figures !== null;

/** The build a side stands for; `null` for none, or for a saved one deleted since. */
function resolve(
  game: GameData,
  gate: PriceGate,
  side: CompareSide | null,
  builds: readonly SavedBuild[],
): Compared | null {
  if (side === null) return null;
  if ("build" in side) {
    return compared(game, gate, loadSavedBuild(side.build, game.snapshot), null);
  }
  const saved = builds.find((b) => b.id === side.saved);
  return saved === undefined
    ? null
    : compared(game, gate, loadSavedBuild(saved.build, game.snapshot), saved.id);
}

function Comparison({ sides, onChange, shared, game }: ComparePageProps & { game: GameData }) {
  const navigate = useNavigate();
  const questName = useQuestName();
  const { gate, who, priceText } = useSharedGate(shared?.profile);
  const { builds } = useSavedBuilds();
  const left = useMemo(
    () => resolve(game, gate, sides.left, builds),
    [game, gate, sides.left, builds],
  );
  const right = useMemo(
    () => resolve(game, gate, sides.right, builds),
    [game, gate, sides.right, builds],
  );
  /** The side being picked for because its button was pressed. An empty one is picked for anyway. */
  const [changing, setChanging] = useState<Which | null>(null);
  const picking: Which | null =
    changing ?? (left === null ? "left" : right === null ? "right" : null);
  const [refused, setRefused] = useState(false);
  const [sharing, setSharing] = useState(false);
  const used = useRef(false);
  const buttons = { left: useRef<HTMLButtonElement>(null), right: useRef<HTMLButtonElement>(null) };
  /** The side whose picker just closed. Its button takes the focus once it has rendered. */
  const focusNext = useRef<Which | null>(null);
  useEffect(() => {
    if (focusNext.current !== null) buttons[focusNext.current].current?.focus();
    focusNext.current = null;
  });

  const use = ({ build, name }: Compared) => {
    if (used.current) return;
    const id = createBuild({
      weaponId: build.weaponId,
      attachments: build.attachments,
      orphaned: build.orphaned,
      name: build.name ?? name,
      description: build.description ?? "",
    });
    setRefused(id === null);
    if (id === null) return;
    used.current = true;
    void navigate({ to: "/builds/$id", params: { id } });
  };
  const close = (which: Which) => {
    setChanging(null);
    focusNext.current = which;
  };

  const now = { left, right };
  const card = (which: Which) => {
    const side = now[which];
    return (
      <SideCard
        ref={buttons[which]}
        label={which === "left" ? "Left build" : "Right build"}
        side={side}
        problems={isKnown(side) ? problemsOf(game, gate, side, side.figures, questName) : []}
        primary={which === "right"}
        onChange={() => setChanging(which)}
        onUse={use}
      />
    );
  };
  const pictures = [left, right].filter(isKnown).map((s) => s.figures.picture);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          {left?.savedId != null ? (
            <Link to="/builds/$id" params={{ id: left.savedId }} className={BACK}>
              Back to the build
            </Link>
          ) : (
            <Link to="/builds" className={BACK}>
              Your builds
            </Link>
          )}
          <h1 className="break-words text-[27px] font-bold leading-[1.15]">
            {shared?.name || "Compare builds"}
          </h1>
          {shared && (
            <p className="mt-1 text-sm text-[var(--color-muted-foreground)]">Shared comparison</p>
          )}
        </div>
        {shared ? (
          <CopyLink />
        ) : (
          left !== null &&
          right !== null && (
            <Button className="h-11" onClick={() => setSharing(true)}>
              Share
            </Button>
          )
        )}
      </div>
      {shared?.description && (
        <p className="max-w-[75ch] whitespace-pre-line break-words text-sm text-[var(--color-foreground-2)]">
          {shared.description}
        </p>
      )}
      {refused && (
        <p role="alert" className="text-sm text-[var(--color-destructive)]">
          This browser didn&apos;t let us save the build. Its storage is full or turned off.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 sm:gap-5">
        {card("left")}
        {card("right")}
      </div>
      {picking !== null && (
        <SidePicker
          key={picking}
          game={game}
          gate={gate}
          title={
            now[picking] !== null
              ? `Change ${now[picking].name}`
              : now[picking === "left" ? "right" : "left"] === null
                ? "Pick a build"
                : `Compare ${now[picking === "left" ? "right" : "left"]!.name} with`
          }
          other={now[picking === "left" ? "right" : "left"]}
          current={now[picking]}
          onPick={(side) => {
            onChange({ ...sides, [picking]: side });
            close(picking);
          }}
          onCancel={changing !== null && now[picking] !== null ? () => close(picking) : null}
        />
      )}
      {isKnown(left) && isKnown(right) && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <StatsPanel game={game} gate={gate} left={left} right={right} />
          <PartsPanel game={game} gate={gate} left={left} right={right} />
        </div>
      )}
      <ProfileNotice />
      <footer className="text-13 text-[var(--color-muted-foreground)]">
        <p>
          {pictures.some((p) => !p.exact) &&
            "Each picture is the closest preset, so it may not show every part. "}
          {priceText} Data from tarkov.dev, {dataDate(game.snapshot.dataAsOf)}.
        </p>
        <PricesLine prices={game.prices} />
      </footer>
      {left !== null && right !== null && (
        <ShareComparison
          open={sharing}
          onClose={() => setSharing(false)}
          left={left}
          right={right}
          profile={who === "you" ? gate : null}
        />
      )}
    </>
  );
}

const BACK = cn(
  "inline-block rounded-[var(--radius)] py-1.5 text-13 text-[var(--color-primary-text)] underline-offset-2 hover:underline",
  focusRing,
);

/** A build as a comparison carries it. The profile someone attached to theirs is not ours to share. */
const withoutProfile = (build: BuildV6): BuildV6 =>
  toBuildPayload(build, { name: build.name ?? "", description: build.description ?? "" });

/** Makes the comparison's link. The builds in it are as they are now, whatever becomes of them. */
function ShareComparison({
  open,
  onClose,
  left,
  right,
  profile,
}: {
  open: boolean;
  onClose: () => void;
  left: Compared;
  right: Compared;
  /** The player's own, or `null` with none to attach. */
  profile: PlayerProfile | null;
}) {
  const titleId = useId();
  const [attach, setAttach] = useState(false);
  const pair = useMemo<BuildPair>(
    () => ({
      v: CURRENT_PAIR_VERSION,
      createdAt: new Date(0).toISOString(),
      left: withoutProfile(left.build),
      right: withoutProfile(right.build),
      ...(attach && profile !== null ? { leftProfile: profile, rightProfile: profile } : {}),
    }),
    [left.build, right.build, attach, profile],
  );
  const link = useSharePair(pair);
  return (
    <Dialog
      open={open}
      onClose={() => {
        onClose();
        // The builds may change before it is opened again.
        link.reset();
      }}
      labelledBy={titleId}
    >
      <DialogPanel className="mx-4 w-[calc(100vw-2rem)] max-w-md">
        <DialogTitle id={titleId}>Share this comparison</DialogTitle>
        <DialogBody className="flex flex-col gap-4">
          <p className="text-sm text-[var(--color-foreground-2)]">
            The link keeps both builds as they are now.
          </p>
          {profile !== null && (
            <AttachProfile
              checked={attach}
              onChange={(next) => {
                setAttach(next);
                link.reset();
              }}
            />
          )}
          <MakeLink link={link} of="comparison" />
          <Button variant="ghost" className="h-11" onClick={onClose}>
            Close
          </Button>
        </DialogBody>
      </DialogPanel>
    </Dialog>
  );
}
