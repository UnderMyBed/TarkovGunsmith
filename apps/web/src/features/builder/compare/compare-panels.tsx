import { itemAvailability, type PriceGate } from "@tarkov/data";
import { cn } from "@tarkov/ui";
import type { GameData } from "../../builds/build-figures.js";
import { PartPicture } from "../bench/part-picture.js";
import { buyLine } from "../bench/where-to-buy.js";
import { useQuestName } from "../quest-names.js";
import {
  partDifferences,
  partEffect,
  priceNotes,
  statLines,
  type Compared,
  type Fitting,
} from "./compare-figures.js";

export type Known = Compared & { figures: NonNullable<Compared["figures"]> };

interface PanelProps {
  game: GameData;
  gate: PriceGate;
  left: Known;
  right: Known;
}

const PANEL =
  "min-w-0 rounded-[var(--radius-panel)] border border-[var(--color-border)] bg-[var(--color-card)] px-3 py-4 sm:px-5";

/** Both builds' stats, and how the right one compares. */
export function StatsPanel({ game, gate, left, right }: PanelProps) {
  const questName = useQuestName();
  const sameName = left.name === right.name;
  const names = sameName ? ["Left", "Right"] : [left.name, right.name];
  const notes = priceNotes(game, gate, [left, right], questName);
  const heading = "py-2 pr-2 text-left align-bottom font-normal";
  const cell = "border-t border-[var(--color-border)] py-2.5 pr-2";
  const figure = cn(cell, "font-mono text-13 tabular-nums sm:text-base");
  return (
    <section aria-label="Stats" className={PANEL}>
      <h2 className="text-lg font-semibold leading-snug">Stats</h2>
      <table className="w-full table-fixed border-collapse font-sans text-sm">
        <colgroup>
          <col className="w-[27%]" />
          <col className="w-[24%]" />
          <col className="w-[24%]" />
          <col />
        </colgroup>
        <thead className="text-13 text-[var(--color-muted-foreground)]">
          <tr>
            <td />
            {names.map((name, i) => (
              <th key={i} scope="col" title={name} className={heading}>
                <span className="line-clamp-2 break-words">{name}</span>
              </th>
            ))}
            <th scope="col" title={`${names[1]} is`} className={heading}>
              <span className="line-clamp-2 break-words">{names[1]} is</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {statLines(game, left.figures, right.figures).map((line) => (
            <tr key={line.label}>
              <th
                scope="row"
                className={cn(cell, "text-left font-normal text-[var(--color-foreground-2)]")}
              >
                {line.label}
              </th>
              <td className={figure}>{line.left}</td>
              <td className={figure}>{line.right}</td>
              <td
                className={cn(
                  cell,
                  "pr-0 text-13",
                  line.direction === "better" && "text-[var(--color-better)]",
                  line.direction === "worse" && "text-[var(--color-worse)]",
                )}
              >
                {line.note}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {game.prices.state === "ready" &&
        notes.map((note) => (
          <p key={note} className="mt-2 text-13 text-[var(--color-muted-foreground)]">
            {note}
          </p>
        ))}
    </section>
  );
}

/**
 * Every slot the builds fill differently, with what each has there. A part in a slot the other
 * build doesn't have is listed after those, on its own: nothing there can be set against it.
 */
export function PartsPanel({ game, gate, left, right }: PanelProps) {
  const { differ, same } = partDifferences(left.figures, right.figures);
  const inBoth = differ.filter((d) => d.left !== "no-slot" && d.right !== "no-slot");
  return (
    <section aria-label="Parts that differ" className={PANEL}>
      <h2 className="text-lg font-semibold leading-snug">
        {differ.length === 0
          ? "The parts are the same"
          : differ.length === 1
            ? "1 part differs"
            : `${differ.length} parts differ`}
      </h2>
      {differ.length > 0 && same > 0 && (
        <p className="text-13 text-[var(--color-muted-foreground)]">
          {same === 1 ? "The other one is the same" : `The other ${same} are the same`}
        </p>
      )}
      {inBoth.length > 0 && (
        <ul aria-label="In both builds’ slots" className="mt-2">
          {inBoth.map(({ path, slot, ...fitted }) => (
            <li key={path} className={ROW}>
              <h3 className={SLOT}>{slot}</h3>
              <div className="grid grid-cols-2 gap-3">
                <Part game={game} gate={gate} side={left} fitting={fitted.left} />
                <Part game={game} gate={gate} side={right} fitting={fitted.right} />
              </div>
            </li>
          ))}
        </ul>
      )}
      {(["left", "right"] as const).map((which) => {
        const other = which === "left" ? "right" : "left";
        const only = differ.filter((d) => d[other] === "no-slot" && d[which] !== "empty");
        if (only.length === 0) return null;
        const side = which === "left" ? left : right;
        const title = `Only ${side.name} has a slot for`;
        return (
          <div key={which} className={cn(ROW, "mt-2 pt-4")}>
            <h3 className="text-sm font-semibold">{title}</h3>
            <ul aria-label={title} className="mt-2 grid grid-cols-2 gap-3">
              {only.map((d) => (
                <li key={d.path}>
                  <p className={SLOT}>{d.slot}</p>
                  <Part game={game} gate={gate} side={side} fitting={d[which]} />
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

const ROW = "border-t border-[var(--color-border)] py-2.5";
const SLOT = "mb-1 text-13 text-[var(--color-muted-foreground)]";

function Part({
  game,
  gate,
  side,
  fitting,
}: {
  game: GameData;
  gate: PriceGate;
  side: Known;
  fitting: Fitting;
}) {
  const questName = useQuestName();
  const part = typeof fitting === "string" ? undefined : game.parts.get(fitting.itemId);
  if (part === undefined) {
    return (
      <p className="self-center text-sm text-[var(--color-muted-foreground)]">
        <span className="sr-only">{side.name}: </span>
        Empty
      </p>
    );
  }
  const a = itemAvailability(part, gate);
  return (
    <div className="flex min-w-0 gap-2.5" title={part.name}>
      <PartPicture itemId={part.id} className="h-11 w-11 bg-[var(--color-bench)]" />
      <div className="min-w-0 text-13 leading-snug text-[var(--color-muted-foreground)]">
        <p className="break-words text-sm text-[var(--color-foreground)]">
          <span className="sr-only">{side.name}: </span>
          {part.shortName}
        </p>
        <p>{partEffect(side.figures, part)}</p>
        <p className={a.available ? undefined : "text-[var(--color-worse)]"}>
          {game.prices.state === "ready" && buyLine(a, questName)}
        </p>
      </div>
    </div>
  );
}
