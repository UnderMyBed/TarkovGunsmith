import type { MapDrawing, MapLock, MapSpot } from "@tarkov/data";
import { markedPlaces, type BossRow } from "./bosses.js";
import { fullyZoomed, toFrame, type Camera, type View } from "./camera.js";
import type { ExitRow, TransitRow } from "./exits.js";
import type { Layer } from "./kept.js";
import { numbersText, openPlaces, type MapPlace, type MapPlan } from "./places.js";
import { isPlacePicked, type Selection } from "./selection.js";

export type MarkKind = "quest" | "exit" | "transit" | "boss" | "lock" | "stash" | "switch";

/** Something drawn on the map, in pixels from the frame's top left. */
export interface Mark {
  readonly key: string;
  readonly kind: MarkKind;
  readonly x: number;
  readonly y: number;
  /** How much room it takes around its middle. */
  readonly radius: number;
  /** What is written on it. */
  readonly text: string;
  /** What is written beside it if there is room, and what to try when there isn't. */
  readonly label: string;
  readonly shortLabel: string;
  /** All of it in words, for a screen reader and the mouse. */
  readonly name: string;
  readonly isOn: boolean;
  /** On another floor than the one shown. */
  readonly isDim: boolean;
  /** A way out that needs something, or a door for a key of the player's quests. */
  readonly isMarked: boolean;
  /** Who gets their place and their label first: low before high. */
  readonly rank: number;
  /** Whether it steps aside for a mark it would cover. */
  readonly canMove: boolean;
  /** What pressing it shows, somewhere to zoom in on, or `null` for one only to look at. */
  readonly press: { readonly select: Selection } | { readonly zoomTo: MapSpot } | null;
  readonly spot: MapSpot;
}

/** All that can be on the map, as the page's lists have it. */
export interface MapThings {
  readonly drawing: MapDrawing;
  readonly plan: MapPlan;
  /** What each numbered place is for, in words. */
  readonly placeName: (place: MapPlace) => string;
  readonly exits: readonly ExitRow[];
  readonly transits: readonly TransitRow[];
  readonly bosses: readonly BossRow[];
  readonly locks: readonly MapLock[];
  readonly stashes: readonly MapSpot[];
  /** The player's quest that needs a key, by the key's id. */
  readonly keyQuests: ReadonlyMap<string, string>;
}

export interface MarkInput {
  readonly view: View;
  readonly camera: Camera;
  readonly things: MapThings;
  readonly layers: Readonly<Record<Layer, boolean>>;
  /** The floor shown, 0 for all. */
  readonly floor: number;
  readonly selection: Selection | null;
}

/** Marks nearer than this, in pixels, are drawn as one. */
const QUESTS_MEET = 25;
const BOSSES_MEET = 22;
/** From this near, a locked door says which key it takes. */
const NAMES_DOORS = 2.4;

type Draft = Pick<Mark, "key" | "kind" | "radius" | "name" | "press"> &
  Partial<Mark> & { readonly spot: MapSpot };

/** Gathers what is near each other on the screen, each around the first of its group. */
function gather<T extends { readonly x: number; readonly y: number }>(
  all: readonly T[],
  reach: number,
): { x: number; y: number; members: T[] }[] {
  const groups: { x: number; y: number; members: T[] }[] = [];
  for (const one of all) {
    const near = groups.find((group) => Math.hypot(group.x - one.x, group.y - one.y) < reach);
    if (near) near.members.push(one);
    else groups.push({ x: one.x, y: one.y, members: [one] });
  }
  return groups;
}

export function mapMarks(input: MarkInput): Mark[] {
  const { view, camera, things, layers, floor, selection } = input;
  const isDim = (spot: MapSpot) => floor !== 0 && spot.floor !== floor;
  const mark = (draft: Draft): Mark => ({
    ...toFrame(view, camera, draft.spot),
    text: "",
    label: "",
    shortLabel: "",
    isOn: false,
    isDim: isDim(draft.spot),
    isMarked: false,
    rank: 9,
    canMove: false,
    ...draft,
  });
  return [
    ...(layers.stashes ? stashMarks(things) : []).map(mark),
    ...lockMarks(things, camera, layers.locks, selection).map(mark),
    ...bossMarks(input, isDim).map(mark),
    ...exitMarks(things, layers.exits, selection).map(mark),
    ...transitMarks(things, layers.exits, selection).map(mark),
    ...placeMarks(input, isDim).map(mark),
  ];
}

const stashMarks = ({ stashes }: MapThings): Draft[] =>
  stashes.map((spot, i) => ({
    key: `stash ${i}`,
    kind: "stash",
    spot,
    radius: 5,
    name: "Hidden stash",
    press: null,
    isDim: false,
  }));

const lockMarks = (
  { locks, keyQuests }: MapThings,
  { zoom }: Camera,
  isShown: boolean,
  selection: Selection | null,
): Draft[] =>
  locks.flatMap(({ key, item, spots }) =>
    spots.flatMap((spot, at) => {
      const isOn = selection?.kind === "lock" && selection.item === item && selection.at === at;
      if (!isShown && !isOn) return [];
      return [
        {
          key: `lock ${item} ${at}`,
          kind: "lock" as const,
          spot,
          radius: 8,
          name: `Locked door, ${key}`,
          label: isOn || zoom > NAMES_DOORS ? key : "",
          rank: 5,
          isOn,
          isMarked: keyQuests.has(item),
          press: { select: { kind: "lock", item, at } as const },
        },
      ];
    }),
  );

function bossMarks(input: MarkInput, isDim: (spot: MapSpot) => boolean): Draft[] {
  const { view, camera, things, layers, selection } = input;
  const picked = selection?.kind === "boss" ? selection.name : null;
  const all = things.bosses
    .filter(({ name }) => layers.bosses || name === picked)
    .flatMap((boss) =>
      markedPlaces(boss).map((place) => ({ boss, place, ...toFrame(view, camera, place) })),
    );
  return gather(all, BOSSES_MEET).map(({ members }) => {
    const here = members.filter(
      ({ boss }, i) => members.findIndex((other) => other.boss === boss) === i,
    );
    const names = here.map(({ boss }) => boss.name);
    const on = names.indexOf(picked ?? "");
    const label = here.map(
      ({ boss, place }) => boss.shortName + (place.chance > 0 ? ` ${place.chance}%` : ""),
    );
    const first = here[0]!;
    return {
      key: `boss ${first.boss.name} ${first.place.u} ${first.place.v}`,
      kind: "boss",
      spot: first.place,
      radius: 10,
      name: here
        .map(({ boss, place }) =>
          [boss.name, ...(place.chance > 0 ? [`${place.chance}%`] : []), place.name ?? ""]
            .filter(Boolean)
            .join(", "),
        )
        .join("; "),
      label:
        here.length > 2 ? `${first.boss.shortName} and ${here.length - 1} more` : label.join(", "),
      rank: 3,
      canMove: true,
      isOn: on >= 0,
      isDim: here.every(({ place }) => isDim(place)),
      // Pressing it again goes on to the next one there.
      press: { select: { kind: "boss", name: names[(on + 1) % names.length]!, all: names } },
    };
  });
}

const exitMarks = ({ exits }: MapThings, isShown: boolean, selection: Selection | null): Draft[] =>
  exits.flatMap((exit) => {
    const { id, name, need, tag, switches } = exit;
    const isOn = selection?.kind === "exit" && selection.id === id;
    if (!isShown && !isOn) return [];
    return [
      {
        key: `exit ${id}`,
        kind: "exit" as const,
        spot: exit,
        radius: 9,
        name: `Way out: ${name}${need === "" ? "" : `. ${need}`}`,
        label: name + (tag === "" ? "" : `, ${tag}`),
        shortLabel: name,
        rank: 1,
        canMove: true,
        isOn,
        isMarked: need !== "",
        press: { select: { kind: "exit", id } as const },
      },
      ...(isOn ? switches : []).map((spot, i) => ({
        key: `switch ${id} ${i}`,
        kind: "switch" as const,
        spot,
        radius: 9,
        name: `Switch for ${name}`,
        label: spot.label,
        rank: 0,
        isOn: true,
        press: null,
      })),
    ];
  });

const transitMarks = (
  { transits }: MapThings,
  isShown: boolean,
  selection: Selection | null,
): Draft[] =>
  transits.flatMap(({ to, name, shortName, need, spots }) => {
    const isOn = selection?.kind === "transit" && selection.to === to;
    if (!isShown && !isOn) return [];
    return spots.map((spot, i) => ({
      key: `transit ${to} ${i}`,
      kind: "transit" as const,
      spot,
      radius: 9,
      name: `To ${name}${need === "" ? "" : `. ${need}`}`,
      label: `To ${shortName}`,
      rank: 2,
      canMove: true,
      isOn,
      press: { select: { kind: "transit", to } as const },
    }));
  });

function placeMarks(input: MarkInput, isDim: (spot: MapSpot) => boolean): Draft[] {
  const { view, camera, things, layers, floor, selection } = input;
  const nearest = fullyZoomed(camera);
  const all = openPlaces(things.plan)
    .map((place) => ({
      place,
      isOn: isPlacePicked(selection, place),
      ...toFrame(view, camera, place),
    }))
    .filter(({ isOn }) => layers.quests || isOn)
    // A group is drawn where its first one is.
    .sort((a, b) => Number(b.isOn) - Number(a.isOn) || a.place.number - b.place.number);
  // What is on the floor shown has marks of its own.
  const groups = [true, false].flatMap((isShown) =>
    gather(
      all.filter(({ place }) => (floor === 0 || place.floor === floor) === isShown),
      QUESTS_MEET,
    ),
  );
  return groups.map(({ members }) => {
    const first = members[0]!.place;
    const atNearest = members.map(({ place }) => toFrame(view, nearest, place));
    const comesApart = gather(atNearest, QUESTS_MEET).length > 1;
    const numbers = members.map(({ place }) => place.number).sort((a, b) => a - b);
    const text = numbersText(numbers);
    const isOne = members.length === 1;
    const middle = (of: "u" | "v") =>
      members.reduce((sum, { place }) => sum + place[of], 0) / members.length;
    return {
      key: `place ${first.number}`,
      kind: "quest",
      spot: first,
      radius: isOne ? 13 : Math.max(20, text.length * 3.6 + 10),
      text,
      name: isOne ? `Place ${text}. ${things.placeName(first)}` : `Places ${numbers.join(", ")}`,
      isOn: members.some(({ isOn }) => isOn),
      isDim: members.every(({ place }) => isDim(place)),
      press: comesApart
        ? { zoomTo: { u: middle("u"), v: middle("v"), floor: 0 } }
        : { select: { kind: "place", spots: members.map(({ place }) => place.spots[0]!) } },
    };
  });
}
