import type { ReactNode } from "react";
import { penetrationChance } from "@tarkov/ballistics";
import type { PriceGate } from "@tarkov/data";
import { cn } from "@tarkov/ui";
import { PartPicture } from "../builder/bench/part-picture.js";
import { formatRub } from "../builder/build-price.js";
import { traderLabel } from "../builder/where-to-get.js";
import { caliberName } from "../builds/calibers.js";
import { questToDo, roundSources, type SourceAccess } from "./access.js";
import { damageText, percentText } from "./ammo-text.js";
import type { Target } from "./armor.js";
import { hitUnit, type AmmoRow } from "./evaluate.js";
import { KillChart, MAX_BARS } from "./kill-chart.js";

const DIM = "text-[var(--color-muted-foreground)]";

/** One round: how it kills, every way to get it, and what else it does. */
export function RoundDetails({
  row,
  target,
  gate,
  inline,
}: {
  row: AmmoRow;
  target: Target;
  gate: PriceGate;
  /** Under its row, which has already named it. */
  inline: boolean;
}) {
  const { round } = row;
  const sources = roundSources(round, gate);
  return (
    <div className="text-13">
      {!inline && (
        <div className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-3.5">
          <PartPicture itemId={round.id} className="aspect-square w-full p-1" />
          <div>
            <h2 className="text-lg font-semibold leading-tight">{round.shortName}</h2>
            <p className={cn("text-sm", DIM)}>
              {caliberName(round.caliber)}. {damageText(round)} damage, {round.penetration}{" "}
              penetration
            </p>
          </div>
        </div>
      )}
      <Part title={`Chance they’re dead after each ${hitUnit(round, 1)}`}>
        <Kill row={row} target={target} />
      </Part>
      <Part title="Where to get it">
        {sources.length === 0 ? (
          <p className={DIM}>No trader sells it and it can’t be crafted. Find it in raid.</p>
        ) : (
          <ul className="divide-y divide-[var(--color-border)]">
            {/* Two offers can read the same, and the list only changes as a whole. */}
            {sources.map((source, i) => (
              <Source key={`${round.id} ${i}`} access={source} gate={gate} />
            ))}
          </ul>
        )}
      </Part>
      <Part title="Other effects">
        <Effects row={row} />
      </Part>
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-1 mt-4 text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function Kill({ row: { round, kill }, target }: { row: AmmoRow; target: Target }) {
  if (kill === null) {
    return <p className={DIM}>It explodes, so hits to kill and armor chances don’t apply.</p>;
  }
  const { curve, hitsToKill, plateBrokenAfter } = kill;
  const { plate, soft } = target;
  const first = plate ?? soft;
  const many = round.projectiles > 1;
  const about: string[] = [];
  if (first !== null) {
    const chance = penetrationChance(
      round.penetration,
      first.armorClass,
      first.currentDurability,
      first.maxDurability,
    );
    about.push(
      `The first ${many ? "pellet" : "hit"} has a ${percentText(chance)}% chance to get through the ${plate ? "plate" : "vest"}.`,
    );
  }
  if (plateBrokenAfter === 1) {
    about.push(`That first ${hitUnit(round, 1)} wears the plate out.`);
  } else if (plateBrokenAfter !== null) {
    about.push(
      `The plate is worn out after ${plateBrokenAfter} ${hitUnit(round, plateBrokenAfter)}.`,
    );
  }
  if (many) about.push("Counts every pellet hitting.");
  return (
    <>
      {about.length > 0 && <p className={DIM}>{about.join(" ")}</p>}
      {hitsToKill === null || hitsToKill > MAX_BARS ? (
        <p className="mt-1">
          It takes {hitsToKill ?? "more than 40"} {hitUnit(round, hitsToKill)}
          {first !== null && ", because the armor stops most of them. Aim for the head or legs"}.
        </p>
      ) : (
        <KillChart curve={curve} hits={hitsToKill} unit={hitUnit(round, 1)} />
      )}
    </>
  );
}

function Source({ access: { source, state }, gate }: { access: SourceAccess; gate: PriceGate }) {
  const { kind, seller, level, gives, needs, priceRUB } = source;
  const quest = questToDo(source, gate);
  const trader = `${state === "level" ? "Needs " : ""}${traderLabel(seller)} LL${level}`;
  return (
    <li className="flex justify-between gap-3 py-[7px]">
      <div className="min-w-0">
        <p className={cn((state === "level" || state === "quest") && "text-[var(--color-worse)]")}>
          {kind === "craft"
            ? `Craft ${gives} at ${seller} ${level}`
            : kind === "barter"
              ? `${trader}, trade for ${gives}`
              : trader}
        </p>
        {needs !== null && <p className={cn("text-12", DIM)}>{needs}</p>}
        {quest !== null && (
          <p className={cn("text-12", state === "quest" ? "text-[var(--color-worse)]" : DIM)}>
            {state === "quest" ? "Needs" : "After"} the quest “{quest}”
          </p>
        )}
      </div>
      {priceRUB === null ? (
        <span className={cn("whitespace-nowrap", DIM)}>No price</span>
      ) : (
        <span className="whitespace-nowrap font-mono">{formatRub(priceRUB)}</span>
      )}
    </li>
  );
}

function Effects({ row: { round, kill, access } }: { row: AmmoRow }) {
  const cost = kill?.hitsToKill && access.priceRUB !== null && kill.hitsToKill * access.priceRUB;
  return (
    <dl className="grid grid-cols-2 gap-x-5 gap-y-[5px]">
      <Change label="Recoil" value={round.recoil} good={-1} />
      <Change label="Accuracy" value={round.accuracy} good={1} />
      <Change label="Light bleed" value={round.lightBleed} good={1} />
      <Change label="Heavy bleed" value={round.heavyBleed} good={1} />
      <Effect label="Speed, m/s">{round.speed}</Effect>
      <Effect label="Armor damage">{round.armorDamage}%</Effect>
      {round.fragmentation > 0 && (
        <Effect label="Fragments">{Math.round(round.fragmentation * 100)}%</Effect>
      )}
      {cost ? <Effect label="Cost to kill">{formatRub(cost)}</Effect> : null}
    </dl>
  );
}

function Effect({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className={DIM}>{label}</dt>
      <dd className="font-mono">{children}</dd>
    </div>
  );
}

/** What the round changes on the gun or the wound, when it does. */
function Change({ label, value, good }: { label: string; value: number; good: 1 | -1 }) {
  if (value === 0) return null;
  const isBetter = value * good > 0;
  return (
    <Effect label={label}>
      <span className={isBetter ? "text-[var(--color-better)]" : "text-[var(--color-worse)]"}>
        {value > 0 ? "+" : "−"}
        {Math.round(Math.abs(value) * 100)}%
        <span className="sr-only">{isBetter ? ", better" : ", worse"}</span>
      </span>
    </Effect>
  );
}
