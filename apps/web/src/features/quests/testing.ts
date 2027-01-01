import type { PriceGate, Quest, QuestData, QuestProgress, QuestStep } from "@tarkov/data";
import { questBook, type QuestBook } from "./book.js";

/** A quest from Prapor that asks for nothing, but for what `over` says. */
export const makeQuest = (slug: string, over: Partial<Quest> = {}): Quest => ({
  id: slug,
  slug,
  name: slug.toUpperCase(),
  trader: "prapor",
  faction: null,
  level: 0,
  prestige: null,
  kappa: false,
  wiki: "",
  loyalty: [],
  reputation: [],
  after: [],
  pools: [],
  hidden: null,
  steps: [],
  failsWith: [],
  failsIf: null,
  rewards: { experience: 0, money: [], standing: [], items: [], other: [] },
  unlocks: [],
  given: [],
  opensTrader: null,
  ...over,
});

/** One thing to look for on no known map, but for what `over` says. */
export const makeStep = (id: string, over: Partial<QuestStep> = {}): QuestStep => ({
  ids: [id],
  kind: "visit",
  text: id,
  count: 1,
  optional: false,
  maps: [],
  time: null,
  foundInRaid: false,
  items: [],
  keys: [],
  gear: null,
  where: over.maps === undefined ? "unlisted" : "map",
  ...over,
});

export const afterDone = (...quests: string[]): Quest["after"] =>
  quests.map((quest) => ({ quest, statuses: ["complete"] }));

const ITEMS = ["key-a", "key-b", "key-c", "marker", "gas", "wire"];

export const makeData = (...quests: Quest[]): QuestData => ({
  schema: 1,
  source: "fixtures",
  dataAsOf: "2027-01-01T00:00:00.000Z",
  items: Object.fromEntries(ITEMS.map((id) => [id, { name: `The ${id}`, shortName: id }])),
  traders: {
    prapor: "Prapor",
    skier: "Skier",
    fence: "Fence",
    ref: "Ref",
    lightkeeper: "Lightkeeper",
  },
  maps: [
    { slug: "customs", name: "Customs" },
    { slug: "factory", name: "Factory" },
    { slug: "streets-of-tarkov", name: "Streets of Tarkov" },
    { slug: "woods", name: "Woods" },
  ],
  quests,
});

export const progressOf = (over: Partial<QuestProgress> = {}): QuestProgress => ({
  faction: null,
  active: [],
  failed: [],
  progress: {},
  done: [],
  ...over,
});

/** Where a player stands, for the functions that change or read it. */
export const at = (
  book: QuestBook | readonly Quest[],
  over: Partial<QuestProgress> = {},
  gate: PriceGate = null,
): { book: QuestBook; progress: QuestProgress; gate: PriceGate } => ({
  book: "data" in book ? book : questBook(makeData(...book)),
  progress: progressOf(over),
  gate,
});

/** The quest of that name. */
export function named(book: QuestBook, name: string): Quest {
  const quest = book.data.quests.find((q) => q.name === name);
  if (quest === undefined) throw new Error(`no quest is called ${name}`);
  return quest;
}
