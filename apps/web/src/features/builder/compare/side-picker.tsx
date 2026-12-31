import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  LoadBuildError,
  loadBuild,
  loadSavedBuild,
  toBuildPayload,
  type PriceGate,
} from "@tarkov/data";
import { Button, Input, cn, focusRing } from "@tarkov/ui";
import { buildFigures, type GameData } from "../../builds/build-figures.js";
import { GunPicture } from "../../builds/gun-picture.js";
import { useSavedBuilds } from "../../builds/saved-builds.js";
import { presetName } from "../bench/picture.js";
import { compared, type Compared } from "./compare-figures.js";
import type { CompareSide } from "./compare-sides.js";

const SHARED_ID = /^[abcdefghjkmnpqrstuvwxyz23456789]{8}$/;

/** The id in a shared build's link, or in the id alone. */
export function sharedBuildId(text: string): string | null {
  const trimmed = text.trim();
  if (SHARED_ID.test(trimmed)) return trimmed;
  const id = /\/builder\/([^/?#]+)\/?(?:[?#]|$)/.exec(trimmed)?.[1];
  return id !== undefined && SHARED_ID.test(id) ? id : null;
}

/** Picks a side of the comparison: one of the player's builds, a preset, or a shared build. */
export function SidePicker({
  game,
  gate,
  title,
  other,
  current,
  onPick,
  onCancel,
}: {
  game: GameData;
  gate: PriceGate;
  title: string;
  /** What is on the other side: builds of its gun come first, and its presets are offered. */
  other: Compared | null;
  /** What is on this side now. */
  current: Compared | null;
  onPick: (side: CompareSide) => void;
  /** `null` with nothing on this side to go back to. */
  onCancel: (() => void) | null;
}) {
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const { builds } = useSavedBuilds();
  const weapon = other?.figures?.bench.weapon ?? current?.figures?.bench.weapon ?? null;
  const yours = useMemo(
    () =>
      builds
        .filter((b) => b.id !== other?.savedId && b.id !== current?.savedId)
        .map((b) => compared(game, gate, loadSavedBuild(b.build, game.snapshot), b.id))
        .sort(
          (a, b) =>
            Number(b.build.weaponId === weapon?.id) - Number(a.build.weaponId === weapon?.id),
        ),
    [builds, game, gate, other, current, weapon],
  );
  const presets = weapon === null ? [] : (game.presets[weapon.id] ?? []);
  // It opens in answer to a press, further down the page than the button.
  useEffect(() => {
    if (onCancel !== null) heading.current?.focus();
    // On opening only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-4 rounded-[var(--radius-panel)] border border-[var(--color-border-strong)] bg-[var(--color-card)] px-4 py-4 sm:px-5"
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          id={titleId}
          ref={heading}
          tabIndex={-1}
          className="text-lg font-semibold leading-snug outline-none"
        >
          {title}
        </h2>
        {onCancel !== null && (
          <Button variant="ghost" className="h-11" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
      <Group title="Your builds">
        {yours.length === 0 ? (
          <p className="text-sm text-[var(--color-muted-foreground)]">
            {builds.length === 0 ? "You have none yet." : "You have no other builds."}{" "}
            <Link
              to="/builds"
              className="text-[var(--color-primary-text)] underline underline-offset-2"
            >
              Start one
            </Link>
          </p>
        ) : (
          <Choices label="Your builds">
            {yours.map((build) => (
              <Choice
                key={build.savedId}
                name={build.name}
                figures={build.figures}
                note={
                  build.figures === null
                    ? "Its gun is no longer in the game"
                    : `${build.figures.bench.weapon.shortName}, ${build.figures.stats}`
                }
                onClick={() => onPick({ saved: build.savedId! })}
              />
            ))}
          </Choices>
        )}
      </Group>
      {weapon !== null && presets.length > 0 && (
        <Group title={`${weapon.shortName} as it’s sold`}>
          <Choices label="Presets">
            {presets.map((preset) => {
              const figures = buildFigures(game, gate, weapon, preset.attachments);
              const name = presetName(preset, weapon.shortName);
              return (
                <Choice
                  key={preset.id}
                  name={name === "default" ? "Default" : name}
                  figures={figures}
                  note={figures.stats}
                  onClick={() =>
                    onPick({
                      build: toBuildPayload(
                        {
                          weaponId: weapon.id,
                          attachments: { ...preset.attachments },
                          orphaned: [],
                        },
                        { name: `${weapon.shortName} ${name}`.slice(0, 60) },
                      ),
                    })
                  }
                />
              );
            })}
          </Choices>
        </Group>
      )}
      <SharedLink onPick={onPick} />
    </section>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </div>
  );
}

function Choices({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <ul aria-label={label} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {children}
    </ul>
  );
}

function Choice({
  name,
  note,
  figures,
  onClick,
}: {
  name: string;
  note: string;
  figures: Compared["figures"];
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "flex h-full w-full items-center gap-3 overflow-hidden rounded-[var(--radius)] border border-[var(--color-border)] text-left hover:border-[var(--color-primary)]",
          focusRing,
        )}
      >
        {figures !== null && (
          <GunPicture
            picture={figures.picture}
            weaponId={figures.bench.weapon.id}
            className="h-14 w-24 shrink-0"
          />
        )}
        <span className="min-w-0 py-1.5 pr-3">
          <span className="block break-words text-sm font-semibold leading-snug">{name}</span>
          <span className="block text-13 text-[var(--color-muted-foreground)]">{note}</span>
        </span>
      </button>
    </li>
  );
}

/** Adds a build someone shared, by its link. */
function SharedLink({ onPick }: { onPick: (side: CompareSide) => void }) {
  const inputId = useId();
  const problemId = useId();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const open = async () => {
    const id = sharedBuildId(text);
    if (id === null) {
      setProblem("That isn’t a shared build’s link. It looks like …/builder/abcd2345.");
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      onPick({ build: await loadBuild(fetch, id) });
    } catch (error) {
      setProblem(
        error instanceof LoadBuildError && error.code === "not-found"
          ? "There is no build at that link."
          : "That build didn’t load. Try again.",
      );
      setBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void open();
      }}
    >
      <label htmlFor={inputId} className="text-sm font-semibold">
        A build someone shared
      </label>
      <div className="flex max-w-xl gap-2">
        <Input
          id={inputId}
          value={text}
          placeholder="Paste its link"
          aria-describedby={problem === null ? undefined : problemId}
          onChange={(e) => {
            setText(e.target.value);
            setProblem(null);
          }}
          className="h-11 min-w-0 flex-1"
        />
        <Button
          type="submit"
          variant="secondary"
          className="h-11"
          disabled={busy || text.trim() === ""}
        >
          {busy ? "Opening…" : "Open"}
        </Button>
      </div>
      {problem !== null && (
        <p id={problemId} role="alert" className="text-sm text-[var(--color-destructive)]">
          {problem}
        </p>
      )}
    </form>
  );
}
