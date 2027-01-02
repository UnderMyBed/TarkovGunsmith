import type { GameMap, GameMode, MapDrawing, MapExit, MapSpot, MapTransit } from "@tarkov/data";
import { lowerFirst } from "../text/words.js";
import type { Side } from "./kept.js";

/** A way out as the page lists it. */
export interface ExitRow extends MapSpot {
  readonly id: string;
  readonly name: string;
  /** What to do or bring, or "" when nothing is known to be needed. */
  readonly need: string;
  /** The same in a few words, for its label on the map. */
  readonly tag: string;
  /** What to have along. */
  readonly bring: readonly string[];
  readonly switches: readonly (MapSpot & { readonly label: string })[];
}

/** Ways out this near each other, as a part of the drawing, with one name and need are one. */
const SAME_SPOT = 0.03;

const isMoney = (item: string) => /^(?:Roubles|Dollars|Euros)$/.test(item);

/** What one more condition of an exit adds to its texts. */
interface Need {
  readonly text: string;
  readonly tag?: string;
  readonly bring?: readonly string[];
}

function costNeed({ item, count }: NonNullable<MapExit["cost"]>): Need {
  if (isMoney(item)) {
    const sum = `${count.toLocaleString("en-US")} ${lowerFirst(item)}`;
    return { text: `About ${sum} each`, tag: sum, bring: [`About ${sum}`] };
  }
  const what = count > 1 ? `${count} ${item}` : item;
  const tag = /^note/i.test(item) ? "note" : /map/i.test(item) ? "map" : "key";
  return { text: `Needs ${what}`, tag, bring: [what] };
}

/** Two are a power lever and the button it gives power to. */
function switchText(count: number): string {
  if (count === 1) return "Turn on its switch first";
  return count === 2
    ? "Pull the power lever, then press the button"
    : `Use its ${count} switches in order`;
}

function needsOf(exit: MapExit): readonly Need[] {
  const { cost, switches, note, flare, coop, name } = exit;
  const needs: Need[] = [];
  if (cost !== null) needs.push(costNeed(cost));
  if (switches.length > 0 && note?.saysSwitch !== true) {
    needs.push({
      text: switchText(switches.length),
      tag: "switch",
    });
  }
  if (flare) {
    needs.push({ text: "Fire a green flare there", tag: "flare", bring: ["Green flare"] });
  }
  if (coop) needs.push({ text: "A PMC and a player Scav leave together", tag: "co-op" });
  if (note !== null) needs.push(note);
  if (/V-Ex/i.test(name)) needs.push({ text: "Leaves once a raid" });
  return needs;
}

function switchLabel({ name, note, switches }: MapExit, index: number): string {
  const saysSwitch = note?.saysSwitch === true;
  if (switches.length === 1) return saysSwitch ? "Button, last" : `Switch for ${name}`;
  const isPair = switches.length === 2 && !saysSwitch;
  const what = isPair ? (index === 0 ? "Power lever" : "Button") : "Switch";
  return `${index + 1}. ${what}`;
}

function exitRow(exit: MapExit): ExitRow {
  const { id, name, u, v, floor } = exit;
  const needs = needsOf(exit);
  return {
    id,
    name,
    u,
    v,
    floor,
    need: needs.map(({ text }) => text).join(". "),
    tag: needs.flatMap(({ tag }) => tag ?? []).join(", "),
    bring: needs.flatMap(({ bring }) => bring ?? []),
    switches: exit.switches.map((spot, i) => ({ ...spot, label: switchLabel(exit, i) })),
  };
}

/** The ways out for one side, the ones that need nothing first. */
export function exitRows({ modes, drawing }: GameMap, mode: GameMode, side: Side): ExitRow[] {
  const rows: ExitRow[] = [];
  for (const exit of modes[mode].exits) {
    if (exit.side !== side && exit.side !== "shared") continue;
    const row = exitRow(exit);
    const isSame = (other: ExitRow) =>
      other.name === row.name &&
      other.need === row.need &&
      Math.hypot(other.u - row.u, other.v - row.v) < SAME_SPOT;
    if (drawing === null || !rows.some(isSame)) rows.push(row);
  }
  return rows.sort(
    (a, b) => Number(a.need !== "") - Number(b.need !== "") || a.name.localeCompare(b.name, "en"),
  );
}

/** A way on to another map. */
export interface TransitRow {
  readonly to: string;
  readonly name: string;
  readonly shortName: string;
  readonly need: string;
  readonly spots: readonly MapSpot[];
}

export const transitRows = (
  { transits }: GameMap,
  side: Side,
  nameOf: (slug: string) => { readonly name: string; readonly shortName: string },
): TransitRow[] =>
  transits
    .filter((transit: MapTransit) => side === "pmc" || !transit.pmcOnly)
    .map(({ to, need, spots }) => ({ to, ...nameOf(to), need: need ?? "", spots }));

/** What to have along for more ways out, and for which ones. */
export function exitItems(
  rows: readonly ExitRow[],
): readonly { readonly name: string; readonly exits: readonly string[] }[] {
  const items = new Map<string, string[]>();
  for (const { name, bring } of rows) {
    for (const item of bring) items.set(item, [...(items.get(item) ?? []), name]);
  }
  return [...items].map(([name, exits]) => ({ name, exits }));
}

/** What to say when a side has no way out. */
export function noExitsText({ name, modes }: GameMap, mode: GameMode): string {
  return modes[mode].exits.length > 0
    ? `Scavs can’t play ${name}.`
    : "tarkov.dev doesn’t list the ways out of this map yet.";
}

/** A drawing's floors that can be looked at, the ground first. */
export const drawnFloors = (
  drawing: MapDrawing | null,
): readonly { readonly index: number; readonly name: string }[] =>
  (drawing?.floors ?? []).flatMap(({ name, image }, index) =>
    image === null ? [] : [{ index, name }],
  );
