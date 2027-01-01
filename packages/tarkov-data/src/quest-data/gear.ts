import type { RawStep } from "./read.js";

/**
 * Labels for steps whose own text doesn't say what to bring, by objective id. A step
 * whose id changes is labelled from its text, and the build warns that the entry is unused.
 */
export const WRITTEN_LABELS: ReadonlyMap<string, string> = new Map([
  // Setup
  ["5c1fa9c986f7740de474cb3d", "Scav gun, Ushanka, and a Scav Vest or JayPC"],
  // The Punisher - Part 6
  ["59ca2fba86f77445e4732b25", "One of the 27 guns on the quest"],
  // Decontamination Service
  ["5c1b778286f774294438b536", "Gas mask or respirator"],
  // Slaughterhouse, on six maps
  ["63a9b3d7813bba58a50c9ee9", "Melee weapon"],
  ["63a9b41dad5cc12f22162022", "Melee weapon"],
  ["63a9b45bda7999196148ba5f", "Melee weapon"],
  ["63a9b557da7999196148ba61", "Melee weapon"],
  ["63a9b5f064b9631d9178276b", "Melee weapon"],
  ["65e0a329893b7bf535c6a9fd", "Melee weapon"],
]);

const UNREAD = "Special gear, see the quest";

/** What to wear or shoot with, from the text: "with an M4A1 on Shoreline" gives "M4A1". */
export function gearLabel(text: string): string {
  const without = /without (?:wearing|using) (?:any )?(.+?)(?: on [A-Z].*| \(.*)?$/.exec(text);
  if (without !== null && !text.includes("while using")) return `No ${without[1]}`;
  const found =
    /(?:while wearing|while using|wearing|using|with) (?:an? |the )?(.+?)(?: on (?:any|[A-Z]).*| in one raid.*| while .*| \(.*| at .*)?$/.exec(
      text,
    )?.[1];
  if (found === undefined || found.length >= 60) return UNREAD;
  return found
    .replace(/^(?:head ?shots?|.*? shots) (?:using|with) (?:an? )?/, "")
    .replace(" without dying", "")
    .replace(" without wearing any", ", no")
    .replace(/(?: headshots?| from (?:over|less).*| in the time.*| in The Lab| on daytime.*)$/, "");
}

/** The items a step's gear is pictured by: its guns, or the first set of what to wear. */
export const gearChoices = (step: RawStep): readonly string[] =>
  step.usingWeapon.length > 0 ? step.usingWeapon : (step.wearing[0] ?? []).map((item) => item.id);

export const needsGear = (step: RawStep): boolean =>
  step.usingWeapon.length +
    step.usingWeaponMods.length +
    step.wearing.length +
    step.notWearing.length >
  0;

/** The choice whose name shares the most words with the label, or the first of them. */
export function pictureOf(
  label: string,
  choices: readonly string[],
  nameOf: (id: string) => string,
): string | null {
  const words = label
    .toLowerCase()
    .split(/[ -]/)
    .filter((word) => word.length > 3);
  const shared = (id: string) => {
    const name = nameOf(id).toLowerCase();
    return words.filter((word) => name.includes(word)).length;
  };
  return choices.reduce<string | null>(
    (best, id) => (best === null || shared(id) > shared(best) ? id : best),
    null,
  );
}
