import type { WeaponSpec } from "@tarkov/ballistics";
import type {
  GunsmithQuest,
  PriceGate,
  QuestBuild,
  QuestLimit,
  QuestPartType,
  QuestStat,
} from "@tarkov/data";
import { listNames } from "../bench/areas.js";
import { shownErgonomics } from "../ergonomics.js";
import type { QuestName } from "../quest-names.js";
import { traderLabel } from "../where-to-get.js";

/** One of the guns a quest asks for. */
export interface QuestAsk {
  readonly quest: GunsmithQuest;
  readonly build: QuestBuild;
}

/** Every quest that asks for `weaponId`, in the data's order. */
export function questsFor(quests: readonly GunsmithQuest[], weaponId: string): QuestAsk[] {
  return quests.flatMap((quest) =>
    quest.builds.filter((b) => b.weaponId === weaponId).map((build) => ({ quest, build })),
  );
}

/** Whether the profile says the quest is finished. A basic profile does not track quests. */
export function isDone(quest: GunsmithQuest, gate: PriceGate): boolean {
  return gate?.mode === "advanced" && (gate.completedQuests ?? []).includes(quest.normalizedName);
}

/** One rule of the quest, and how the build does on it. */
export interface QuestCheck {
  readonly key: string;
  readonly label: string;
  readonly wanted: string;
  readonly value: string;
  readonly passes: boolean;
}

/** What is checked: the build's stats, parts and magazine. */
export interface QuestSubject {
  readonly spec: WeaponSpec;
  readonly partIds: ReadonlySet<string>;
  /** Rounds, or `null` with no magazine on the gun. */
  readonly magazine: number | null;
}

/** Upstream's part types in the words players use. */
const PART_TYPE_NAMES: Readonly<Record<string, string>> = {
  Silencer: "Sound suppressor",
  "Comb. tact. device": "Tactical device",
};

interface Measured {
  readonly label: string;
  readonly decimals: number;
  readonly unit: string;
  readonly of: (subject: QuestSubject) => number | null;
}

/** The limits a build's own figures answer. The rest depend on the gun in the player's stash. */
const MEASURED: Partial<Record<QuestStat, Measured>> = {
  magazineCapacity: { label: "Magazine", decimals: 0, unit: " rounds", of: (s) => s.magazine },
  ergonomics: {
    label: "Ergonomics",
    decimals: 1,
    unit: "",
    of: (s) => shownErgonomics(s.spec.ergonomics),
  },
  recoil: {
    label: "Total recoil",
    decimals: 1,
    unit: "",
    of: (s) => s.spec.verticalRecoil + s.spec.horizontalRecoil,
  },
  effectiveDistance: {
    label: "Sight range",
    decimals: 0,
    unit: " m",
    of: (s) => s.spec.sightingRange,
  },
  weight: { label: "Weight", decimals: 2, unit: " kg", of: (s) => s.spec.weight },
};
const ORDER = Object.keys(MEASURED) as QuestStat[];

const within = (value: number, { compare, value: limit }: QuestLimit) =>
  compare === ">=" ? value >= limit : value <= limit;

/** Below this a difference is adding decimals up in binary, not a stat. */
const NOISE = 1e-6;
function passes(value: number, limit: QuestLimit): boolean {
  return within(value, limit) || Math.abs(value - limit.value) < NOISE;
}

/** `value` to its usual decimals, or to as many as it takes not to read as passing when it fails. */
function shown(value: number, limit: QuestLimit, decimals: number): string {
  const ok = passes(value, limit);
  for (let d = decimals; d < 6; d++) {
    const text = String(Number(value.toFixed(d)));
    if (within(Number(text), limit) === ok) return text;
  }
  return String(value);
}

const orMore = (limit: QuestLimit, unit = "") =>
  `${limit.value}${unit} or ${limit.compare === ">=" ? "more" : "less"}`;

/** Every rule of `build` that the figures and parts on screen can answer. */
export function questChecks(
  build: QuestBuild,
  subject: QuestSubject,
  partTypes: Readonly<Record<string, QuestPartType>>,
  nameOf: (itemId: string) => string,
): QuestCheck[] {
  const fitted = (on: boolean) => ({ value: on ? "Fitted" : "Missing", passes: on });
  const checks: QuestCheck[] = [
    ...build.partTypes.map((id) => {
      const type = partTypes[id];
      const name = type?.name ?? "Part";
      return {
        key: id,
        label: PART_TYPE_NAMES[name] ?? name,
        wanted: "Any",
        ...fitted(type?.partIds.some((p) => subject.partIds.has(p)) === true),
      };
    }),
    ...build.parts.map((id) => ({
      key: id,
      label: nameOf(id),
      wanted: "This exact part",
      ...fitted(subject.partIds.has(id)),
    })),
  ];
  for (const stat of ORDER) {
    const limit = build.limits.find((l) => l.stat === stat);
    const measured = MEASURED[stat];
    if (limit === undefined || measured === undefined) continue;
    const { label, decimals, unit } = measured;
    const value = measured.of(subject);
    checks.push({
      key: stat,
      label,
      wanted: orMore(limit, unit),
      value: value === null ? "None" : `${shown(value, limit, decimals)}${unit}`,
      passes: value !== null && passes(value, limit),
    });
  }
  return checks;
}

/** The rules nothing here can answer, as the end of "In the game, also check …", or `null`. */
export function questReminder(build: QuestBuild): string | null {
  const words: Partial<Record<QuestStat, string>> = {
    durability: "durability",
    height: "height in your stash",
    width: "width in your stash",
    accuracy: "accuracy",
    muzzleVelocity: "muzzle velocity",
  };
  const left = build.limits.flatMap((l) => {
    const word = words[l.stat];
    if (word === undefined) return [];
    const cells = l.stat === "height" || l.stat === "width";
    return [`${word} (${orMore(l, cells ? (l.value === 1 ? " cell" : " cells") : "")})`];
  });
  return left.length === 0 ? null : listNames(left);
}

export interface QuestOpening {
  readonly text: string;
  /** The player cannot take the quest yet. */
  readonly waiting: boolean;
}

/**
 * When the player gets the quest. Against a profile it names only what is still missing; a basic
 * profile tracks no quests, so the ones that come first are named without saying they are not done.
 */
export function questOpening(
  quest: GunsmithQuest,
  gate: PriceGate,
  questName: QuestName,
): QuestOpening {
  if (isDone(quest, gate)) return { text: "You’ve done this quest.", waiting: false };
  const only = quest.faction === null ? "" : ` Only ${quest.faction} players get it.`;
  if (quest.hiddenGate) {
    return { text: `The game data doesn’t say when this quest opens.${only}`, waiting: false };
  }
  const levels = quest.traderLevels.filter(
    ({ trader, level }) =>
      gate === null || (gate.traders[trader as keyof typeof gate.traders] ?? 0) < level,
  );
  const tooLow = gate === null || gate.level < quest.minPlayerLevel;
  const at = [
    ...levels.map(({ trader, level }) => `${traderLabel(trader)} LL${level}`),
    ...(tooLow && quest.minPlayerLevel > 1 ? [`level ${quest.minPlayerLevel}`] : []),
  ];
  const known = gate?.mode === "advanced" ? (gate.completedQuests ?? []) : [];
  const after = quest.after
    .filter((a) => !known.includes(a.quest))
    .map(
      (a) =>
        `${a.active ? "you’ve taken" : "you finish"} ${questName(a.quest) ?? "an earlier quest"}`,
    );
  if (at.length === 0 && after.length === 0) {
    return { text: `You can take this quest now.${only}`, waiting: false };
  }
  const when = [
    ...(at.length === 0 ? [] : [`at ${listNames(at)}`]),
    ...(after.length === 0 ? [] : [`once ${listNames(after)}`]),
  ].join(", ");
  const sure = gate !== null && (at.length > 0 || gate.mode === "advanced");
  const ready = sure ? " You can get the build ready now." : "";
  return { text: `You get this quest ${when}.${only}${ready}`, waiting: sure };
}
