import { DEFAULT_PROFILE, type Quest, type QuestData } from "@tarkov/data";

/** The quest data with the lookups the page's rules need. Made once per file. */
export interface QuestBook {
  readonly data: QuestData;
  readonly bySlug: ReadonlyMap<string, Quest>;
  /** By quest: the ones that wait for it to be complete. */
  readonly leadsTo: ReadonlyMap<string, readonly Quest[]>;
  /** By quest: the ones that wait for it in any way, or count it among others. */
  readonly waiting: ReadonlyMap<string, readonly Quest[]>;
  /** By trader: the quest that has to be done before they give any. */
  readonly openers: ReadonlyMap<string, Quest>;
  /** By quest: the ones that fail when it is finished. */
  readonly failing: ReadonlyMap<string, readonly Quest[]>;
  /** By quest: everything a search looks in, folded. */
  readonly words: ReadonlyMap<string, QuestWords>;
}

interface QuestWords {
  readonly name: string;
  readonly trader: string;
  /** One for each step: its text and its items' names. */
  readonly steps: readonly string[];
}

/** Lower case, with a space for anything but letters and digits, and apostrophes left out. */
export const fold = (text: string): string =>
  text
    .normalize("NFC")
    .toLowerCase()
    .replace(/['’‘]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

function byQuest(
  quests: readonly Quest[],
  named: (quest: Quest) => readonly string[],
): Map<string, Quest[]> {
  const found = new Map<string, Quest[]>();
  for (const quest of quests) {
    for (const slug of new Set(named(quest))) {
      found.set(slug, [...(found.get(slug) ?? []), quest]);
    }
  }
  return found;
}

/** The quests a quest waits for, with the one that opens its trader. */
export function requirements(
  { openers }: Pick<QuestBook, "openers">,
  quest: Quest,
): Quest["after"] {
  const opener = openers.get(quest.trader)?.slug;
  return opener === undefined ||
    opener === quest.slug ||
    quest.after.some((need) => need.quest === opener)
    ? quest.after
    : [...quest.after, { quest: opener, statuses: ["complete"] }];
}

export function questBook(data: QuestData): QuestBook {
  const { quests } = data;
  const openers = new Map(
    quests.flatMap((quest) =>
      quest.opensTrader === null ? [] : [[quest.opensTrader, quest] as const],
    ),
  );
  return {
    data,
    bySlug: new Map(quests.map((quest) => [quest.slug, quest])),
    leadsTo: byQuest(quests, ({ after }) =>
      after.filter((need) => need.statuses.includes("complete")).map((need) => need.quest),
    ),
    waiting: byQuest(quests, (quest) => [
      ...requirements({ openers }, quest).map((need) => need.quest),
      ...quest.pools.flatMap((pool) => pool.quests),
    ]),
    openers,
    failing: byQuest(quests, (quest) => quest.failsWith),
    words: new Map(
      quests.map((quest) => [
        quest.slug,
        {
          name: fold(quest.name),
          trader: fold(traderName({ data }, quest.trader)),
          steps: quest.steps.map((step) =>
            // A mark no search can hold keeps a match within one name.
            [step.text, ...step.items.map((id) => itemName({ data }, id))].map(fold).join("|"),
          ),
        },
      ]),
    ),
  };
}

type Names = Pick<QuestBook, "data">;

export const traderName = ({ data }: Names, slug: string): string => data.traders[slug] ?? slug;

const plain = (name: string) => name.replace(/ Default$/, "");

/** Without the " Default" upstream ends a gun's stock build with. */
export const itemName = ({ data }: Names, id: string): string => plain(data.items[id]?.name ?? id);

export const shortItemName = ({ data }: Names, id: string): string =>
  plain(data.items[id]?.shortName ?? id);

export const mapName = ({ data }: Names, slug: string): string =>
  data.maps.find((map) => map.slug === slug)?.name ?? slug;

/** What a chip or a narrow column calls a map. */
export const shortMapName = (book: Names, slug: string): string =>
  slug === "streets-of-tarkov" ? "Streets" : mapName(book, slug);

const TRADER_ORDER = [
  ...Object.keys(DEFAULT_PROFILE.traders),
  "fence",
  "ref",
  "btr-driver",
  "lightkeeper",
];

/** Where a trader comes in a list: as in the game, and one it doesn't know last. */
export function traderRank(slug: string): number {
  const rank = TRADER_ORDER.indexOf(slug);
  return rank < 0 ? TRADER_ORDER.length : rank;
}
