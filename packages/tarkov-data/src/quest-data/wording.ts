import type { RawQuest } from "./read.js";

/** What the game calls each skill, by upstream's id. */
const SKILLS: ReadonlyMap<string, string> = new Map(
  Object.entries({
    AimDrills: "Aim drills",
    Assault: "Assault rifles",
    AttachedLauncher: "Underbarrel launchers",
    Attention: "Attention",
    Charisma: "Charisma",
    CovertMovement: "Covert movement",
    Crafting: "Crafting",
    DMR: "DMRs",
    Endurance: "Endurance",
    HMG: "Heavy machine guns",
    Health: "Health",
    HeavyVests: "Heavy vests",
    HideoutManagement: "Hideout management",
    Immunity: "Immunity",
    Intellect: "Intellect",
    LMG: "Light machine guns",
    Launcher: "Grenade launchers",
    LightVests: "Light vests",
    MagDrills: "Mag drills",
    Melee: "Melee",
    Metabolism: "Metabolism",
    Perception: "Perception",
    Pistol: "Pistols",
    Revolver: "Revolvers",
    SMG: "Submachine guns",
    Search: "Search",
    Shotgun: "Shotguns",
    Sniper: "Bolt-action rifles",
    Strength: "Strength",
    StressResistance: "Stress resistance",
    Surgery: "Surgery",
    Throwing: "Throwables",
    TroubleShooting: "Troubleshooting",
    Vitality: "Vitality",
    WeaponTreatment: "Weapon maintenance",
  }),
);

/** A skill's name, and whether it is the game's: a new skill goes by upstream's id, in words. */
export function skillName(id: string): { name: string; known: boolean } {
  const name = SKILLS.get(id);
  if (name !== undefined) return { name, known: true };
  const words = id.replace(/(?<=[a-z])[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);
  return { name: words, known: false };
}

/**
 * What fails a quest, by condition id: upstream sends these without a text. The
 * build warns of an entry whose id it no longer has.
 */
export const WRITTEN_FAILS: ReadonlyMap<string, string> = new Map([
  // The Survivalist Path - Tough Guy
  ["5d25d0d186f7740a22515975", "use medicine"],
  // Create a Distraction - Part 2
  ["660d5f95f9b871558e7515b5", "hit Kaban or Kolontay"],
  // Bullshit
  ["5c1233ac86f77406fa13baea", "kill a Rogue or a Goon on Lighthouse"],
  // A Difficult Choice
  ["5f04539a29383318cb417b44", "kill Sanitar on Shoreline"],
  // Friend Among Strangers
  ["6667196a74bbc3a671ef49f8", "kill a Scav or a boss"],
  // Small Business - Part 2
  ["6667323ff686168c451ad02c", "kill a boss"],
  // Hot Wheels
  ["673f5069fd98c4d6d89e7a4c", "place the marker on Customs instead"],
  // To the Light - Getting Acquainted, and Make Amends
  ["639c6674eb92d6238e058dea", "let your reputation with Lightkeeper drop to 0"],
  ["63a6c775d4153566a073285b", "let your reputation with Lightkeeper drop to 0"],
  // To the Light - Trust but Verify, whose other conditions are The Lab's other exits
  ["6a880caf5989359cea77db78", "die, go missing or leave by any exit but the Ventilation Shaft"],
]);

/** How a raid ends, as upstream names it: not surviving it, and getting out. */
const LOST_RAID = ["ExpBonusKilled", "ExpBonusLeft", "ExpBonusMissingInAction"];
const GOT_OUT = ["ExpBonusRunner", "ExpBonusSurvived"];

type FailCondition = Exclude<RawQuest["failConditions"][number], { type: "taskStatus" }>;

/** What a condition asks the player not to do, after "Fails if you", or "" for one without words. */
export function failText({ id, type, count, exitStatus = [] }: FailCondition): string {
  const isAny = (ends: readonly string[]) =>
    type === "extract" &&
    exitStatus.length === ends.length &&
    ends.every((status) => exitStatus.includes(status));
  const text =
    WRITTEN_FAILS.get(id) ??
    (isAny(LOST_RAID)
      ? "die, go missing or leave the raid early"
      : isAny([...LOST_RAID, ...GOT_OUT])
        ? "end the raid before every step is done"
        : "");
  if (text === "" || count === 1) return text;
  return `${text} ${count === 2 ? "twice" : `${count} times`}`;
}

interface Named {
  readonly id: string;
  readonly name: string;
  readonly prestige: number | null;
  readonly faction: string | null;
  readonly level: number;
  /** The name of the first map its first step names. */
  readonly map: string | null;
  /** The name of the first quest it waits for. */
  readonly after: string | null;
}

type Mark = (quest: Named, index: number) => string | null;

const prestigeMark = ({ prestige }: Named): string =>
  prestige === null ? "no prestige" : `prestige ${prestige}`;

const MARKS: readonly Mark[] = [
  ({ faction }) => faction,
  ({ map }) => map,
  ({ after }) => after && `after ${after}`,
  ({ level }) => `level ${level}`,
  (_, index) => `version ${index + 1}`,
];

function groupBy(quests: readonly Named[], key: (quest: Named) => string): Named[][] {
  const groups = new Map<string, Named[]>();
  for (const quest of quests) {
    const group = groups.get(key(quest));
    if (group === undefined) groups.set(key(quest), [quest]);
    else group.push(quest);
  }
  return [...groups.values()];
}

/**
 * Each quest's name by id. Quests that share one get what sets them apart in brackets: prestige,
 * then, if some still share it, whichever of side, map, the quest before or level differs in all
 * of those, else a number.
 */
export function distinctNames(quests: readonly Named[]): Map<string, string> {
  const names = new Map<string, string>();
  for (const sharing of groupBy(quests, (quest) => quest.name)) {
    const prestiged = sharing.length > 1 && sharing.some((quest) => quest.prestige !== null);
    const groups = prestiged ? groupBy(sharing, (quest) => prestigeMark(quest)) : [sharing];
    for (const group of groups) {
      const marks =
        group.length === 1
          ? [""]
          : MARKS.map((mark) => group.map(mark)).find(
              (told) => !told.includes(null) && new Set(told).size === group.length,
            )!;
      group.forEach((quest, index) => {
        const told = [prestiged ? prestigeMark(quest) : "", marks[index]].filter(Boolean);
        names.set(quest.id, told.length === 0 ? quest.name : `${quest.name} (${told.join(", ")})`);
      });
    }
  }
  return names;
}
