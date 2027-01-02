import { GAME_MODES, type GameMode } from "@tarkov/data";

export const LAYERS = ["quests", "exits", "bosses", "locks", "stashes"] as const;
/** Something the map can show or leave out. */
export type Layer = (typeof LAYERS)[number];

/** Whom the ways out are for. */
export const SIDES = ["pmc", "scav"] as const;
export type Side = (typeof SIDES)[number];

/** What the page remembers between visits. */
export interface KeptChoices {
  readonly mode: GameMode;
  readonly side: Side;
  readonly layers: Readonly<Record<Layer, boolean>>;
  /** The map the player last picked, by slug, or `null` before they have. */
  readonly map: string | null;
}

const KEY = "tg:maps";

export const FIRST_CHOICES: KeptChoices = {
  mode: "pvp",
  side: "pmc",
  layers: { quests: true, exits: true, bosses: true, locks: false, stashes: false },
  map: null,
};

const isOneOf = <T extends string>(all: readonly T[], value: unknown): value is T =>
  (all as readonly unknown[]).includes(value);

/** The choices in a stored text. Anything missing or unreadable is as on a first visit. */
export function parseChoices(raw: string | null): KeptChoices {
  let stored: unknown;
  try {
    stored = JSON.parse(raw ?? "null");
  } catch {
    return FIRST_CHOICES;
  }
  if (typeof stored !== "object" || stored === null) return FIRST_CHOICES;
  const { mode, side, layers, map } = stored as Partial<Record<keyof KeptChoices, unknown>>;
  const on = (typeof layers === "object" && layers !== null ? layers : {}) as Partial<
    Record<Layer, unknown>
  >;
  const isOn = (layer: Layer) => {
    const value = on[layer];
    return typeof value === "boolean" ? value : FIRST_CHOICES.layers[layer];
  };
  return {
    mode: isOneOf(GAME_MODES, mode) ? mode : FIRST_CHOICES.mode,
    side: isOneOf(SIDES, side) ? side : FIRST_CHOICES.side,
    layers: {
      quests: isOn("quests"),
      exits: isOn("exits"),
      bosses: isOn("bosses"),
      locks: isOn("locks"),
      stashes: isOn("stashes"),
    },
    map: typeof map === "string" ? map : null,
  };
}

export function readChoices(): KeptChoices {
  try {
    return parseChoices(window.localStorage.getItem(KEY));
  } catch {
    return FIRST_CHOICES;
  }
}

/**
 * Changes what is stored now, which another tab can have changed too. A browser that refuses only
 * forgets it, which is no error.
 */
export function keepChoices(change: (now: KeptChoices) => KeptChoices): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(change(readChoices())));
  } catch {
    // Storage is full or turned off.
  }
}
