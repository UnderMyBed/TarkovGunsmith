import type { Fail } from "../snapshot/records.js";
import { EXIT_NOTES } from "./exit-notes.js";
import type { Position, Projector } from "./project.js";
import type { RawExit, RawMap } from "./read.js";
import type { GameMode, MapExit, MapSpot } from "./types.js";

/** Ways out upstream lists on a map they are not on, by map slug and name. */
const NOT_HERE: Readonly<Record<string, readonly string[]>> = {
  "ground-zero": ["Scav Bunker", "Pinewood Basement (Co-Op)"],
};

/** The name of one that upstream has no name for, and that is nowhere near one it has. */
export const UNNAMED_EXIT = "New way out, name not listed yet";

/** How near, in metres, a PvP way out has to be for a nameless one to be the same. */
const SAME_EXIT_METRES = 12;

/** How far off its drawing a way out may be, as a share of the drawing. Some are past its edge. */
const MARGIN = 0.15;
/** How many of a map's may be further off. With more, it is the drawing's alignment that is wrong. */
const FEW = 3;

const COOP = /co-op/i;
const FLARE = /flare/i;
const SUFFIX = / \((?:flare|co-op)\)/i;

const metresApart = (a: Position, b: Position): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Names a mode's ways out. `texts` are the mode's translations, and `known` PvP's ways out. */
function namer(
  texts: ReadonlySet<string>,
  known: readonly RawExit[],
  pvpTexts: ReadonlySet<string>,
) {
  const named = known.filter((exit) => pvpTexts.has(exit.name));
  return ({ name, position }: RawExit): string => {
    if (texts.has(name)) return name;
    const near = named
      .map((exit) => ({ name: exit.name, metres: metresApart(exit.position, position) }))
      .filter(({ metres }) => metres < SAME_EXIT_METRES)
      .sort((a, b) => a.metres - b.metres);
    return near[0]?.name ?? UNNAMED_EXIT;
  };
}

/** The switches of a way out in the order they are used: a lever that powers a button is first. */
function switchesOf(exit: RawExit, switches: RawMap["switches"]): Position[] {
  const byId = new Map(switches.map((one) => [one.id, one]));
  const opens = switches.filter((one) => one.activates.some(({ extract }) => extract === exit.id));
  const chained = opens.flatMap((end) => {
    const chain = [end];
    for (;;) {
      const before = byId.get(String(chain[0]!.activatedBy));
      if (before === undefined || chain.includes(before)) break;
      chain.unshift(before);
    }
    return chain;
  });
  // Upstream doesn't say what some switches do, but lists them for the way out, the last used first.
  const listed = exit.switches.flatMap((id) => byId.get(id) ?? []).reverse();
  return (listed.length > chained.length ? listed : chained).map(({ position }) => position);
}

const isOff = ({ u, v }: MapSpot): boolean =>
  [u, v].some((share) => share <= -MARGIN || share >= 1 + MARGIN);

interface ExitSources {
  readonly slug: string;
  readonly mode: GameMode;
  readonly raw: RawMap;
  readonly texts: ReadonlySet<string>;
  readonly pvp: { readonly raw: RawMap; readonly texts: ReadonlySet<string> };
  readonly project: Projector;
  readonly itemName: (id: string, at: string) => string;
  /** Called with each hand-kept note that is used. */
  readonly noted: (name: string) => void;
  readonly fail: Fail;
  readonly warn: (text: string) => void;
}

/** A map's ways out in one mode, in upstream's order. */
export function readExits(sources: ExitSources): MapExit[] {
  const { slug, mode, raw, texts, pvp, project, itemName, noted, fail, warn } = sources;
  const nameOf = namer(texts, pvp.raw.extracts, pvp.texts);
  const kept = raw.extracts
    .map((exit) => ({ exit, name: nameOf(exit) }))
    .filter(({ name }) => !NOT_HERE[slug]?.includes(name))
    // The season has PMCs only, so the ones that take a PMC and a Scav are closed.
    .filter(
      ({ exit, name }) => !(mode === "season" && exit.faction === "shared" && COOP.test(name)),
    );

  const isStray = ({ exit }: (typeof kept)[number]) => isOff(project.exitSpot(exit.position));
  const strays = kept.filter(isStray);
  for (const { name } of strays) {
    const text = `maps/${slug}/${mode}: way out ${name} is off the drawing`;
    if (strays.length > FEW) fail(text);
    else warn(text);
  }

  const used = new Set<string>();
  const shown = kept.filter((one) => !isStray(one));
  return shown.map(({ exit, name }): MapExit => {
    const at = `maps/${slug}/${mode}: way out ${name}`;
    // Upstream gives a PMC's and a Scav's way out at one place the same id.
    const shared = shown.filter((other) => other.exit.id === exit.id).length > 1;
    const id = exit.id.slice(0, 8) + (shared ? `-${exit.faction}` : "");
    if (used.has(id)) fail(`${at}: id ${id} is used twice`);
    used.add(id);

    const note = exit.faction === "scav" ? undefined : EXIT_NOTES[slug]?.[name];
    if (note !== undefined) noted(name);
    return {
      id,
      name: name.replace(SUFFIX, ""),
      side: exit.faction,
      ...project.exitSpot(exit.position),
      cost: exit.transferItem
        ? { item: itemName(exit.transferItem.item, at), count: exit.transferItem.count }
        : null,
      flare: FLARE.test(name),
      coop: exit.faction === "shared" && COOP.test(name),
      switches: switchesOf(exit, raw.switches).map(project.spot),
      note: note ?? null,
    };
  });
}
