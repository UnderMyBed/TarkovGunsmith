import { readQuestProgress, type HideoutLog, type QuestProgress } from "@tarkov/data";
import { hasQuests, type AddedBuilds, type Offer, type TakenProgress } from "../builds/backup.js";
import { profileText } from "./profile-text.js";

const list = (what: readonly string[]) => new Intl.ListFormat("en-GB").format(what);

export const builds = (n: number) => `${n} ${n === 1 ? "build" : "builds"}`;

const questsText = ({ active, done }: QuestProgress) =>
  `${active.length} ${active.length === 1 ? "quest" : "quests"} under way and ${done.length} finished`;

const total = (counts: Readonly<Record<string, number>>) =>
  Object.values(counts).reduce((sum, n) => sum + n, 0);

/** "4 station levels built". */
export function levelsText({ levels }: HideoutLog): string {
  const built = total(levels);
  return `${built === 0 ? "no" : built} station ${built === 1 ? "level" : "levels"} built`;
}

function hideoutText(log: HideoutLog): string {
  const items = total(log.items);
  return `${levelsText(log)} and ${items === 0 ? "no" : items} ${items === 1 ? "item" : "items"} put aside`;
}

/** What loading a file brought besides builds, as the start of its report. */
export function loadedText({ profile, quests }: TakenProgress["took"], hideout: boolean): string {
  const what = [
    ...(profile ? ["your profile"] : []),
    ...(hideout ? ["your hideout"] : []),
    ...(quests ? [`your quests: ${questsText(readQuestProgress().progress)}`] : []),
  ];
  return what.length === 0 ? "" : `Loaded ${list(what)}. `;
}

/** What loading a file did to the builds, as sentences. */
export function report({ added, same, refused }: AddedBuilds, unreadable: number): string {
  const lines = [
    added + same + refused + unreadable === 0
      ? "There are no builds in the file."
      : added > 0
        ? `Added ${builds(added)}.`
        : "No builds were added.",
  ];
  if (same > 0) lines.push(`${builds(same)} ${same === 1 ? "was" : "were"} already here.`);
  if (unreadable > 0) lines.push(`${builds(unreadable)} in the file can’t be read.`);
  if (refused > 0) {
    lines.push(`This browser wouldn’t store ${builds(refused)}: its storage is full or off.`);
  }
  return lines.join(" ");
}

/** What of a file this version can't read, as the end of its report. */
export const unreadableText = (quests: boolean, hideout: boolean): string =>
  [
    ...(quests ? [" The quests in the file can’t be read by this version of the site."] : []),
    ...(hideout ? [" The hideout in the file can’t be read by this version of the site."] : []),
  ].join("");

/** The player's `what` that this version can't read. The file may hold what this page set instead. */
const leftOut = (what: string, hasOther: boolean) =>
  (hasOther
    ? `The ${what} in the file is only what you set on this page: the one stored here can’t be read by this version of the site. `
    : `Your ${what} here can’t be read by this version of the site, so it isn’t in the file. `) +
  "Don’t clear this browser’s data if you want to keep it.";

/** What is in a backup file, or is here and can't be. */
export interface SavedParts {
  readonly profile: boolean;
  readonly quests: boolean;
  readonly hideout: boolean;
  readonly builds: number;
}

/** What went into a backup file, and what couldn't. */
export function savedText(
  saved: SavedParts,
  unreadable: Pick<SavedParts, "quests" | "hideout" | "builds">,
): string {
  const what = [
    ...(saved.profile ? ["your profile"] : []),
    ...(saved.quests ? ["your quests"] : []),
    ...(saved.hideout ? ["your hideout"] : []),
    ...(saved.builds > 0 ? [builds(saved.builds)] : []),
  ];
  const lines = [
    what.length === 0
      ? "The file is empty: there’s no profile, quest, hideout or build here yet."
      : `Saved ${list(what)}.`,
  ];
  if (unreadable.quests) lines.push(leftOut("quest list", saved.quests));
  if (unreadable.hideout) lines.push(leftOut("hideout", saved.hideout));
  if (unreadable.builds > 0) {
    lines.push(
      `${builds(unreadable.builds)} here can’t be read by this version of the site, so ${unreadable.builds === 1 ? "it isn’t" : "they aren’t"} in the file. Don’t clear this browser’s data if you want to keep ${unreadable.builds === 1 ? "it" : "them"}.`,
    );
  }
  return lines.join(" ");
}

/** Asks whether what the file has should take the place of the player's own, `mine`. */
export function offerText({ profile, quests }: Offer, mine: QuestProgress): string {
  const yours = `You have ${questsText(mine)}.`;
  if (profile === null) {
    return `The file also has ${questsText(quests)}. ${yours} Use the file’s quests in place of yours?`;
  }
  const finished = profile.completedQuests?.length ?? 0;
  const about =
    quests !== null
      ? `It has ${questsText(quests)}. ${yours} `
      : finished > 0
        ? `It has ${finished} finished ${finished === 1 ? "quest" : "quests"}, and you have ${mine.done.length}. `
        : hasQuests(mine)
          ? "Your quests stay. "
          : "";
  return `The file also has a profile: ${profileText(profile)}. ${about}Use it in place of yours?`;
}

/** Asks whether the file's hideout should take the place of the player's own, `mine`. */
export const hideoutOfferText = (theirs: HideoutLog, mine: HideoutLog): string =>
  `The file also has a hideout: ${hideoutText(theirs)}. Yours has ${hideoutText(mine)}. Use the file’s hideout in place of yours?`;

/** What removing would take, whether or not this version can read it. */
export interface Removable {
  readonly profile: boolean;
  readonly quests: boolean;
  readonly hideout: boolean;
}

/** The words for removing everything but the builds, or `null` with nothing to remove. */
export function removeText(
  { profile, quests, hideout }: Removable,
  unreadable: Pick<Removable, "quests" | "hideout">,
): {
  readonly button: string;
  readonly question: string;
  readonly keep: string;
  readonly done: string;
} | null {
  if (!profile && !quests && !hideout) return null;
  const withQuests = profile || quests;
  const parts = [...(withQuests ? ["quests"] : []), ...(hideout ? ["hideout"] : [])];
  const what = [
    ...(profile ? ["your level", "traders"] : []),
    ...(withQuests ? ["all your quest progress"] : []),
    ...(hideout ? ["your hideout"] : []),
  ];
  const about = [
    ...(withQuests ? ["your quest list, what you’ve finished and your step counts"] : []),
    ...(hideout ? ["your station levels and item counts"] : []),
  ];
  const unread = [
    ...(unreadable.quests ? ["quests"] : []),
    ...(unreadable.hideout ? ["hideout"] : []),
  ];
  const warning =
    unread.length === 0
      ? ""
      : ` This version of the site can’t read the ${list(unread)} stored here.`;
  return {
    button: `Remove my ${profile ? "profile" : list(parts)}`,
    question: `Remove ${list(what)} from this browser? That’s ${about.join(", and ")}.${warning} Your builds stay.`,
    keep: withQuests && !profile ? "Keep them" : "Keep it",
    done: `Your ${list([...(profile ? ["profile"] : []), ...parts])} ${withQuests ? "were" : "was"} removed.`,
  };
}
