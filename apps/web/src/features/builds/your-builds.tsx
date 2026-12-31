import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import type { PriceGate } from "@tarkov/data";
import { Button, Input, cn, focusRing } from "@tarkov/ui";
import { useQuestName } from "../builder/quest-names.js";
import { caliberName } from "./calibers.js";
import { savedCard, type GameData } from "./build-figures.js";
import { GunPicture } from "./gun-picture.js";
import { openBuild } from "./open-build.js";
import {
  createBuild,
  removeBuild,
  saveEdit,
  storeBuild,
  useSavedBuilds,
  type SavedBuild,
} from "./saved-builds.js";

const CARD =
  "flex h-full flex-col overflow-hidden rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-card)]";

/** The player's builds, last changed first. A deleted one can be brought back until they leave. */
export function YourBuilds({
  game,
  gate,
  onRefused,
}: {
  game: GameData;
  gate: PriceGate;
  /** The browser refused to store something. */
  onRefused: () => void;
}) {
  const { builds, unreadable } = useSavedBuilds();
  const [deleted, setDeleted] = useState<readonly SavedBuild[]>([]);
  /** A build just brought back, whose card takes the focus its Undo button had. */
  const [restored, setRestored] = useState<string | null>(null);
  const [said, setSaid] = useState("");

  const gone = deleted.filter((d) => !builds.some((b) => b.id === d.id));
  const cards = [
    ...builds.map((build) => ({ build, isDeleted: false })),
    ...gone.map((build) => ({ build, isDeleted: true })),
  ].sort((a, b) => b.build.updatedAt - a.build.updatedAt || (a.build.id < b.build.id ? -1 : 1));

  return (
    <section aria-label="Your builds" className="flex flex-col gap-3">
      <p role="status" className="sr-only">
        {said}
      </p>
      {cards.length === 0 && (
        <p className="text-sm text-[var(--color-muted-foreground)]">
          None yet. Pick a gun below to start one. Builds are saved in this browser as you edit.
        </p>
      )}
      {cards.length > 0 && (
        <ul
          aria-label="Saved builds"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          {cards.map(({ build, isDeleted }) => (
            <li key={build.id}>
              {isDeleted ? (
                <DeletedCard
                  name={nameOf(game, build)}
                  onUndo={() => {
                    if (!storeBuild(build.id, build)) return onRefused();
                    setDeleted((all) => all.filter((d) => d.id !== build.id));
                    setRestored(build.id);
                    setSaid(`${nameOf(game, build)} is back.`);
                  }}
                />
              ) : (
                <SavedCard
                  game={game}
                  gate={gate}
                  saved={build}
                  focused={restored === build.id}
                  onDelete={() => {
                    setDeleted((all) => [...all.filter((d) => d.id !== build.id), build]);
                    setRestored(null);
                    removeBuild(build.id);
                  }}
                  onSaid={setSaid}
                  onRefused={onRefused}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {unreadable > 0 && (
        <p className="text-13 text-[var(--color-muted-foreground)]">
          {unreadable === 1
            ? "One more build is stored here, but this version of the site can't read it. It hasn't been deleted."
            : `${unreadable} more builds are stored here, but this version of the site can't read them. They haven't been deleted.`}
        </p>
      )}
    </section>
  );
}

/** What a build is called: its own name, or its gun's. */
function nameOf(game: GameData, { build }: Pick<SavedBuild, "build">): string {
  const name = "name" in build ? build.name : undefined;
  if (name) return name;
  const weapon = game.weapons.get(build.weaponId);
  return weapon === undefined ? "Unnamed build" : `${weapon.shortName} build`;
}

function SavedCard({
  game,
  gate,
  saved,
  focused,
  onDelete,
  onSaid,
  onRefused,
}: {
  game: GameData;
  gate: PriceGate;
  saved: SavedBuild;
  focused: boolean;
  onDelete: () => void;
  onSaid: (text: string) => void;
  onRefused: () => void;
}) {
  const questName = useQuestName();
  const link = useRef<HTMLAnchorElement>(null);
  const renameButton = useRef<HTMLButtonElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const [renaming, setRenaming] = useState(false);
  const wasRenaming = useRef(false);
  useEffect(() => {
    if (focused) link.current?.focus();
  }, [focused]);
  useEffect(() => {
    // The name field takes the place of the button that was pressed, and gives it back.
    if (renaming) {
      nameInput.current?.focus();
      nameInput.current?.select();
    } else if (wasRenaming.current) renameButton.current?.focus();
    wasRenaming.current = renaming;
  }, [renaming]);

  const opened = useMemo(() => openBuild(saved, game.snapshot), [saved, game.snapshot]);
  const weapon = game.weapons.get(saved.build.weaponId);
  const card = useMemo(
    () => (weapon === undefined ? null : savedCard(game, gate, weapon, opened.build, questName)),
    [game, gate, weapon, opened, questName],
  );
  const name = nameOf(game, saved);
  const edit = {
    weaponId: opened.build.weaponId,
    attachments: opened.build.attachments,
    orphaned: opened.build.orphaned,
    name: opened.build.name ?? "",
    description: opened.build.description ?? "",
    locked: opened.locked,
    aside: opened.aside,
    bought: opened.bought,
  };

  return (
    <article aria-label={name} className={CARD}>
      {card !== null && weapon !== undefined && (
        <GunPicture picture={card.picture} weaponId={weapon.id} className="aspect-[2.5] w-full" />
      )}
      <div className="flex flex-1 flex-col gap-1 px-4 pb-1 pt-3 text-sm">
        {renaming ? (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const next = new FormData(e.currentTarget).get("name");
              // Its place in the list stays: a new name is no change to the build.
              const kept = saveEdit(
                saved.id,
                { ...edit, name: typeof next === "string" ? next.trim() : "" },
                saved.updatedAt,
              );
              if (!kept) onRefused();
              setRenaming(false);
            }}
          >
            <Input
              name="name"
              aria-label="Build name"
              defaultValue={edit.name}
              placeholder={name}
              maxLength={60}
              ref={nameInput}
              className="h-11 min-w-0 flex-1"
              onKeyDown={(e) => {
                if (e.key === "Escape") setRenaming(false);
              }}
            />
            <Button type="submit" variant="secondary" className="h-11 px-3">
              Save
            </Button>
          </form>
        ) : (
          <div className="flex items-baseline justify-between gap-3">
            <Link
              ref={link}
              to="/builds/$id"
              params={{ id: saved.id }}
              className={cn(
                "min-w-0 break-words rounded-[var(--radius)] text-base font-semibold hover:text-[var(--color-primary-text)]",
                focusRing,
              )}
            >
              {name}
            </Link>
            {weapon !== undefined && (
              <span className="shrink-0 text-13 text-[var(--color-muted-foreground)]">
                {caliberName(weapon.properties.caliber)}
              </span>
            )}
          </div>
        )}
        {card === null ? (
          <p className="text-13 text-[var(--color-worse)]">
            This build&apos;s gun is no longer in the game.
          </p>
        ) : (
          <>
            <p className="flex flex-wrap justify-between gap-x-3 text-[var(--color-foreground-2)]">
              <span>{card.stats}</span>
              <span className="font-mono text-13">
                {card.price ?? (game.prices.state === "ready" ? "" : "—")}
              </span>
            </p>
            <p
              className={cn(
                "text-13",
                card.status.problem
                  ? "text-[var(--color-worse)]"
                  : "text-[var(--color-muted-foreground)]",
              )}
            >
              {card.status.text}
            </p>
          </>
        )}
      </div>
      <div className="flex px-2 pb-1.5">
        {card !== null && (
          <>
            <CardAction
              ref={renameButton}
              label={`Rename ${name}`}
              onClick={() => setRenaming(true)}
            >
              Rename
            </CardAction>
            <CardAction
              label={`Duplicate ${name}`}
              onClick={() => {
                // What is ticked off the list was bought for the build it is on.
                const copy = { ...edit, name: `${name} copy`.slice(0, 60), bought: null };
                if (createBuild(copy) === null) onRefused();
                else onSaid(`Made a copy: ${copy.name}.`);
              }}
            >
              Duplicate
            </CardAction>
          </>
        )}
        <CardAction label={`Delete ${name}`} onClick={onDelete}>
          Delete
        </CardAction>
      </div>
    </article>
  );
}

function CardAction({
  label,
  ...props
}: { label: string } & Pick<React.ComponentProps<typeof Button>, "ref" | "onClick" | "children">) {
  return (
    <Button variant="ghost" aria-label={label} className="h-11 px-2 text-13 sm:h-9" {...props} />
  );
}

/** Stands where a deleted build was. */
function DeletedCard({ name, onUndo }: { name: string; onUndo: () => void }) {
  const undoButton = useRef<HTMLButtonElement>(null);
  // It takes the place of the button that was pressed.
  useEffect(() => undoButton.current?.focus(), []);
  return (
    <div className={cn(CARD, "items-center justify-center gap-3 border-dashed px-4 py-8 text-sm")}>
      <p role="status" className="max-w-full break-words text-center">
        Deleted {name}
      </p>
      <Button variant="secondary" className="h-11" ref={undoButton} onClick={onUndo}>
        Undo
      </Button>
    </div>
  );
}
