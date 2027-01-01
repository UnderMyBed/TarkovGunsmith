import type {
  Quest,
  QuestData,
  QuestItems,
  QuestRewards,
  QuestStep,
  QuestUnlock,
} from "./types.js";

/** An item by its position in {@link PackedQuestData.items}. */
type ItemPosition = number;
type PackedItems = readonly (readonly [ItemPosition, number])[];

type PackedStep = Omit<QuestStep, "items" | "keys" | "gear"> & {
  readonly items: readonly ItemPosition[];
  readonly keys: readonly (readonly ItemPosition[])[];
  readonly gear: { readonly label: string; readonly item: ItemPosition | null } | null;
};
type PackedRewards = Omit<QuestRewards, "items"> & { readonly items: PackedItems };
type PackedUnlock = { readonly item: ItemPosition; readonly level: number } & (
  { readonly trader: string } | { readonly station: string }
);
type PackedQuest = Omit<Quest, "pools" | "steps" | "rewards" | "unlocks" | "given"> & {
  /** Quests by their position in {@link PackedQuestData.quests}. */
  readonly pools: readonly { readonly atLeast: number; readonly quests: readonly number[] }[];
  readonly steps: readonly Partial<PackedStep>[];
  readonly rewards: Partial<PackedRewards>;
  readonly unlocks: readonly PackedUnlock[];
  readonly given: PackedItems;
};

/**
 * {@link QuestData} as `/data/quests.json` holds it: the same data, written to download small.
 * Items, and the quests of a pool, are named by position, and a field at its usual value is left out. Only
 * {@link packQuestData} and {@link unpackQuestData} read this shape.
 */
export type PackedQuestData = Omit<QuestData, "items" | "quests"> & {
  /** Id, name, and the short name when it is another. */
  readonly items: readonly (readonly [string, string, string?])[];
  readonly quests: readonly Partial<PackedQuest>[];
};

const USUAL_STEP = {
  count: 1,
  optional: false,
  maps: [],
  time: null,
  foundInRaid: false,
  items: [],
  keys: [],
  gear: null,
  where: "map",
} as const;
const USUAL_REWARDS = { experience: 0, money: [], standing: [], items: [], other: [] } as const;
const USUAL_QUEST = {
  faction: null,
  level: 0,
  prestige: null,
  kappa: false,
  loyalty: [],
  reputation: [],
  after: [],
  pools: [],
  hidden: null,
  failsWith: [],
  failsIf: null,
  rewards: {},
  unlocks: [],
  opensTrader: null,
  given: [],
} as const;

const WIKI = "https://escapefromtarkov.fandom.com/wiki/";

/** The value without the fields that are at their usual one. */
function lean<T extends object>(value: T, usual: Readonly<Record<string, unknown>>): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(
      ([key, field]) =>
        !Object.hasOwn(usual, key) || JSON.stringify(field) !== JSON.stringify(usual[key]),
    ),
  ) as Partial<T>;
}

/** The quest data as it is served. Loses nothing: {@link unpackQuestData} gives it back. */
export function packQuestData(data: QuestData): PackedQuestData {
  const ids = Object.keys(data.items);
  const positions = new Map(ids.map((id, position) => [id, position]));
  const ref = (id: string): ItemPosition => {
    const position = positions.get(id);
    if (position === undefined) throw new Error(`quests name item ${id}, which has no name`);
    return position;
  };
  const questAt = new Map(data.quests.map((quest, position) => [quest.slug, position]));
  const questRef = (slug: string): number => {
    const position = questAt.get(slug);
    if (position === undefined) throw new Error(`a pool names quest ${slug}, which is not held`);
    return position;
  };
  const counted = (items: readonly QuestItems[]): PackedItems =>
    items.map(({ item, count }) => [ref(item), count]);
  return {
    ...data,
    items: ids.map((id) => {
      const { name, shortName } = data.items[id]!;
      return name === shortName ? [id, name] : [id, name, shortName];
    }),
    quests: data.quests.map((quest) =>
      lean<PackedQuest>(
        {
          ...quest,
          wiki: quest.wiki.startsWith(WIKI) ? quest.wiki.slice(WIKI.length) : quest.wiki,
          pools: quest.pools.map((pool) => ({ ...pool, quests: pool.quests.map(questRef) })),
          steps: quest.steps.map((step) =>
            lean<PackedStep>(
              {
                ...step,
                items: step.items.map(ref),
                keys: step.keys.map((any) => any.map(ref)),
                gear: step.gear && {
                  label: step.gear.label,
                  item: step.gear.item === null ? null : ref(step.gear.item),
                },
              },
              USUAL_STEP,
            ),
          ),
          rewards: lean<PackedRewards>(
            { ...quest.rewards, items: counted(quest.rewards.items) },
            USUAL_REWARDS,
          ),
          unlocks: quest.unlocks.map((unlock) => ({ ...unlock, item: ref(unlock.item) })),
          given: counted(quest.given),
        },
        USUAL_QUEST,
      ),
    ),
  };
}

/** The quest data every reader uses, from the served file. */
export function unpackQuestData(packed: PackedQuestData): QuestData {
  const idAt = (position: ItemPosition): string => {
    const item = packed.items[position];
    if (item === undefined) throw new Error(`quests.json: no item at position ${position}`);
    return item[0];
  };
  const slugAt = (position: number): string => {
    const slug = packed.quests[position]?.slug;
    if (slug === undefined) throw new Error(`quests.json: no quest at position ${position}`);
    return slug;
  };
  const counted = (items: PackedItems): QuestItems[] =>
    items.map(([position, count]) => ({ item: idAt(position), count }));
  return {
    ...packed,
    items: Object.fromEntries(
      packed.items.map(([id, name, shortName = name]) => [id, { name, shortName }]),
    ),
    quests: packed.quests.map((lacking): Quest => {
      const quest = { ...USUAL_QUEST, ...lacking } as PackedQuest;
      const rewards = { ...USUAL_REWARDS, ...quest.rewards } as PackedRewards;
      return {
        ...quest,
        wiki: /^(https:\/\/|$)/.test(quest.wiki) ? quest.wiki : WIKI + quest.wiki,
        pools: quest.pools.map((pool) => ({ ...pool, quests: pool.quests.map(slugAt) })),
        steps: quest.steps.map((short): QuestStep => {
          const step = { ...USUAL_STEP, ...short } as PackedStep;
          return {
            ...step,
            items: step.items.map(idAt),
            keys: step.keys.map((any) => any.map(idAt)),
            gear: step.gear && {
              label: step.gear.label,
              item: step.gear.item === null ? null : idAt(step.gear.item),
            },
          };
        }),
        rewards: { ...rewards, items: counted(rewards.items) },
        unlocks: quest.unlocks.map((unlock): QuestUnlock => ({
          ...unlock,
          item: idAt(unlock.item),
        })),
        given: counted(quest.given),
      };
    }),
  };
}
