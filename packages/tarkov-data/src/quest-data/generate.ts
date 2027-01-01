import { z } from "zod";
import { fetchAmmoDocuments } from "../ammo-data/generate.js";
import { namedItemSchema, once, read, stationNames } from "../ammo-data/read.js";
import type { TarkovJsonClient } from "../client.js";
import { newestUpdated } from "../prices/table.js";
import { keptQuestProblems } from "../snapshot/generate.js";
import {
  checkDocuments,
  checkItemNames,
  collectProblems,
  floorProblems,
  isRecord,
  readTraders,
  translationKey,
  untranslated,
  type Fail,
} from "../snapshot/records.js";
import type { SnapshotSource } from "../snapshot/types.js";
import { MOST_DAY_STEPS, QUEST_FLOORS } from "./limits.js";
import { questSchema, type QuestDocuments, type RawQuest } from "./read.js";
import { stepReader } from "./steps.js";
import {
  QUEST_DATA_SCHEMA,
  type Quest,
  type QuestData,
  type QuestItems,
  type QuestRewards,
  type QuestUnlock,
} from "./types.js";
import { distinctNames, failText, skillName, WRITTEN_FAILS } from "./wording.js";

/** Fetch the documents the quest data needs, translations merged. */
export async function fetchQuestDocuments(client: TarkovJsonClient): Promise<QuestDocuments> {
  const [shared, maps] = await Promise.all([
    fetchAmmoDocuments(client),
    client.fetchResource<QuestDocuments["maps"]>("maps"),
  ]);
  return { ...shared, maps };
}

const MONEY: Readonly<Record<string, "RUB" | "USD" | "EUR">> = {
  "5449016a4bdc2d6f028b456f": "RUB",
  "5696686a4bdc2da3298b456a": "USD",
  "569668774bdc2da2298b4568": "EUR",
};

const prestigeSchema = z.array(
  z.object({ id: z.string(), prestigeLevel: z.number().int().positive() }),
);

/** Upstream lists some rewards once per piece. */
function summed(items: readonly QuestItems[]): QuestItems[] {
  const counts = new Map<string, number>();
  for (const { item, count } of items) counts.set(item, (counts.get(item) ?? 0) + count);
  return [...counts].map(([item, count]) => ({ item, count }));
}

/** Follows every id a quest names, and collects the names of what it finds. */
function nameReader(docs: QuestDocuments, fail: Fail) {
  const items: Record<string, { name: string; shortName: string }> = {};
  const traders: Record<string, string> = {};
  const traderById = new Map(readTraders(docs.traders, fail).map((t) => [t.id, t]));
  const readItem = once((id): string => {
    const item = read(namedItemSchema, docs.items.items[id], `items/${id}`, fail);
    if (item === null) return "";
    checkItemNames(item, fail);
    items[id] = { name: item.name, shortName: item.shortName };
    return item.name;
  });
  return {
    items,
    traders,
    /** An item's name. */
    item: (id: string, at: string): string => {
      if (docs.items.items[id] !== undefined) return readItem(id);
      fail(`${at}: item ${id} is not in the items document`);
      return "";
    },
    /** A trader's slug and name. */
    trader: (id: string, at: string): { slug: string; name: string } => {
      const found = traderById.get(id);
      if (found === undefined) {
        fail(`${at}: trader ${id} is not in the traders document`);
        return { slug: "", name: "" };
      }
      const { normalizedName: slug, name } = found;
      traders[slug] = name;
      return { slug, name };
    },
  };
}

/**
 * Build the Quests page's data from the upstream documents.
 *
 * Strict like the other game data: every quest and every step must parse, every id they name must
 * resolve, and a type of step, requirement or status the site does not know is a problem. They are
 * collected into one `SnapshotDriftError`. Built from `upstream`, it must also meet
 * {@link QUEST_FLOORS}.
 *
 * What only costs some wording does not stop a release, and goes to `warn`: a skill without a name
 * here, a fail condition without words, a quest without a wiki link, and a text written by hand for
 * something upstream dropped.
 *
 * What a step sells is not read: upstream lists every item in the game for some of them.
 */
export function buildQuestData(
  docs: QuestDocuments,
  source: SnapshotSource,
  warn: (text: string) => void = () => undefined,
): QuestData {
  const { fail, throwIfProblems } = collectProblems();
  checkDocuments(docs, fail);
  if (!isRecord(docs.hideout)) fail("hideout: expected an id-keyed object");
  if (!isRecord(docs.maps) || !isRecord(docs.maps.maps)) fail("maps: expected `maps` map");
  throwIfProblems();

  const dataAsOf = newestUpdated(docs.items.items);
  if (dataAsOf === null) fail("items: no item carries an `updated` timestamp");

  const names = nameReader(docs, fail);
  const stationName = stationNames(docs.hideout, fail);
  const { maps, stepsOf, staleLabels } = stepReader(docs, names.item, fail);
  const prestiges = new Map(
    read(prestigeSchema, docs.tasks.prestige, "tasks: prestige", fail)?.map((p) => [
      p.id,
      p.prestigeLevel,
    ]),
  );

  const raws = new Map<string, RawQuest>();
  const slugs = new Set<string>();
  for (const [id, raw] of Object.entries(docs.tasks.tasks)) {
    const quest = read(questSchema, raw, `tasks/${id}`, fail);
    if (quest === null) continue;
    raws.set(id, quest);
    if (quest.name === translationKey(id, "name")) fail(untranslated(`tasks/${id}`, "name"));
    if (slugs.has(quest.normalizedName)) fail(`tasks/${id}: another quest shares its slug`);
    slugs.add(quest.normalizedName);
  }

  const slugOf = (id: string, at: string, what: string): string => {
    const slug = raws.get(id)?.normalizedName;
    if (slug === undefined && docs.tasks.tasks[id] === undefined) {
      fail(`${at}: ${what} ${id}, which is not in the tasks document`);
    }
    return slug ?? "";
  };

  const rewardsOf = (raw: RawQuest, at: string): QuestRewards => {
    const given = raw.finishRewards;
    const items = summed(given.items);
    const skills = given.skillLevelReward.map(({ skill, level }) => {
      const { name, known } = skillName(skill);
      if (!known) warn(`${at}: skill ${skill} has no name here`);
      return `${name} skill +${level}`;
    });
    return {
      experience: raw.experience,
      money: items.flatMap(({ item, count }) => {
        const currency = MONEY[item];
        return currency === undefined ? [] : [{ currency, amount: count }];
      }),
      standing: given.traderStanding.map(({ trader, standing }) => ({
        trader: names.trader(trader, at).slug,
        value: standing,
      })),
      items: items.filter(({ item }) => MONEY[item] === undefined),
      other: [
        ...skills,
        ...given.traderUnlock.map((id) => `${names.trader(id, at).name} starts trading with you`),
        ...(given.customization.length > 0 ? ["a hideout or clothing item"] : []),
        ...(given.achievement.length > 0 ? ["an achievement"] : []),
      ],
    };
  };

  const unlocksOf = (raw: RawQuest, at: string): QuestUnlock[] => {
    const given = [raw.startRewards, raw.finishRewards];
    const offers = given
      .flatMap((rewards) => rewards.offerUnlock)
      .map(({ item, trader, level }) => ({
        item,
        trader: names.trader(trader, at).slug,
        level,
      }));
    const crafts = given
      .flatMap((rewards) => rewards.craftUnlock)
      .flatMap(({ item, station, level }) => {
        if (docs.hideout[station] !== undefined) {
          return [{ item, station: stationName(station), level }];
        }
        fail(`${at}: station ${station} is not in the hideout document`);
        return [];
      });
    // Upstream sends some offers twice.
    const all = new Map([...offers, ...crafts].map((unlock) => [JSON.stringify(unlock), unlock]));
    for (const { item } of all.values()) names.item(item, at);
    return [...all.values()];
  };

  /** The lists a quest waits for. Each quest counts once, and the quest itself never does. */
  const poolsOf = (raw: RawQuest, at: string): Quest["pools"] =>
    raw.otherRequirements.flatMap((other) => {
      if (other.type !== "questPool") return [];
      const counted = [...new Set(other.quests)].filter((id) => id !== raw.id);
      if (other.value > counted.length) {
        fail(`${at}: asks for ${other.value} of ${counted.length} quests`);
      }
      return [{ atLeast: other.value, quests: counted.map((id) => slugOf(id, at, "counts")) }];
    });

  const failsIfOf = (raw: RawQuest, at: string): Quest["failsIf"] => {
    const texts = raw.failConditions.flatMap((condition) => {
      if ("task" in condition) return [];
      const text = failText(condition);
      if (text === "") warn(`${at}: no words for fail condition ${condition.id}`);
      return [text];
    });
    return texts.find((text) => text !== "") ?? texts[0] ?? null;
  };

  const quests: Quest[] = [];
  for (const [id, raw] of raws) {
    const at = `tasks/${id}`;
    const prestige =
      raw.requiredPrestige == null ? null : (prestiges.get(raw.requiredPrestige) ?? 0);
    if (prestige === 0)
      fail(`${at}: prestige ${raw.requiredPrestige} is not in the tasks document`);
    const wiki = raw.wikiLink?.startsWith("https://") ? raw.wikiLink : "";
    if (wiki === "") warn(`${at}: no wiki link`);
    const rewards = rewardsOf(raw, at);
    const given = summed(raw.startRewards.items);
    for (const { item } of [...rewards.items, ...given]) names.item(item, at);
    const needs = raw.traderRequirements.map((need) => ({
      ...need,
      trader: names.trader(need.trader, at).slug,
    }));
    const hidden = raw.otherRequirements.map((other) => other.type);
    const [opensTrader, ...otherTraders] = new Set(raw.finishRewards.traderUnlock);
    if (otherTraders.length > 0) {
      fail(`${at}: opens ${otherTraders.length + 1} traders, and only one can be held`);
    }
    quests.push({
      id,
      slug: raw.normalizedName,
      name: raw.name,
      trader: names.trader(raw.trader, at).slug,
      faction: raw.factionName === "Any" ? null : raw.factionName,
      level: raw.minPlayerLevel,
      prestige,
      kappa: raw.kappaRequired,
      wiki,
      loyalty: needs.flatMap(({ requirementType, trader, value }) =>
        requirementType === "level" ? [{ trader, level: value }] : [],
      ),
      reputation: needs.flatMap(({ requirementType, trader, compareMethod, value }) =>
        requirementType === "reputation" ? [{ trader, compare: compareMethod, value }] : [],
      ),
      after: raw.taskRequirements.map(({ task, status }) => ({
        quest: slugOf(task, at, "comes after"),
        statuses: status,
      })),
      pools: poolsOf(raw, at),
      hidden: hidden.includes("globalVariable")
        ? "variable"
        : hidden.includes("dialogue")
          ? "dialogue"
          : null,
      steps: stepsOf(raw.objectives, at),
      failsWith: raw.failConditions.flatMap((c) =>
        "task" in c ? [slugOf(c.task, at, "fails with")] : [],
      ),
      failsIf: failsIfOf(raw, at),
      rewards,
      unlocks: unlocksOf(raw, at),
      opensTrader: opensTrader === undefined ? null : names.trader(opensTrader, at).slug,
      given,
    });
  }

  const mapName = new Map(maps.map((map) => [map.slug, map.name]));
  const nameOf = distinctNames(
    quests.map((quest) => ({
      ...quest,
      map: mapName.get(quest.steps[0]?.maps[0] ?? "") ?? null,
      after: quests.find((q) => q.slug === quest.after[0]?.quest)?.name ?? null,
    })),
  );
  keptQuestProblems(quests.length).forEach(fail);
  if (source === "upstream") {
    staleLabels().forEach(warn);
    const conditions = new Set(
      [...raws.values()].flatMap((raw) =>
        raw.failConditions.flatMap((c) => ("task" in c ? [] : [c.id])),
      ),
    );
    for (const id of WRITTEN_FAILS.keys()) {
      if (!conditions.has(id)) {
        warn(`tasks: no fail condition is ${id}, which has a hand-written text`);
      }
    }
    floorProblems(questCounts(quests), QUEST_FLOORS).forEach(fail);
    const byDay = quests.flatMap((q) => q.steps).filter((step) => step.time === "day").length;
    if (byDay > MOST_DAY_STEPS) {
      fail(
        `maps: ${byDay} steps are by day only, more than ${MOST_DAY_STEPS}; ` +
          "is night-factory missing from the lists?",
      );
    }
  }
  throwIfProblems();

  return {
    schema: QUEST_DATA_SCHEMA,
    source,
    dataAsOf: dataAsOf!, // null has already failed the build above
    items: names.items,
    traders: names.traders,
    maps,
    quests: quests.map((quest) => ({ ...quest, name: nameOf.get(quest.id)! })),
  };
}

/** What {@link QUEST_FLOORS} holds an upstream build to. */
export function questCounts(quests: readonly Quest[]) {
  const steps = quests.flatMap((quest) => quest.steps);
  const unlocks = quests.flatMap((quest) => quest.unlocks);
  const count = <T>(list: readonly T[], matches: (entry: T) => boolean) =>
    list.filter(matches).length;
  const waiting = (status: Quest["after"][number]["statuses"][number]) =>
    count(
      quests.flatMap((quest) => quest.after),
      ({ statuses }) => statuses.includes(status),
    );
  const keyed = (...kinds: readonly string[]) =>
    count(steps, (s) => s.keys.length > 0 && kinds.includes(s.kind));
  return {
    quests: quests.length,
    wikiLinks: count(quests, (q) => q.wiki !== ""),
    usec: count(quests, (q) => q.faction === "USEC"),
    bear: count(quests, (q) => q.faction === "BEAR"),
    kappa: count(quests, (q) => q.kappa),
    prestige: count(quests, (q) => q.prestige !== null),
    levels: count(quests, (q) => q.level > 0),
    loyalty: count(quests, (q) => q.loyalty.length > 0),
    reputation: count(quests, (q) => q.reputation.length > 0),
    afterComplete: waiting("complete"),
    afterActive: waiting("active"),
    afterFailed: waiting("failed"),
    pools: count(quests, (q) => q.pools.length > 0),
    hiddenVariable: count(quests, (q) => q.hidden === "variable"),
    hiddenDialogue: count(quests, (q) => q.hidden === "dialogue"),
    failsWith: count(quests, (q) => q.failsWith.length > 0),
    failsIf: count(quests, (q) => (q.failsIf ?? "") !== ""),
    steps: steps.length,
    mergedSteps: count(steps, (s) => s.ids.length > 1),
    optionalSteps: count(steps, (s) => s.optional),
    countedSteps: count(steps, (s) => s.count > 1),
    mapSteps: count(steps, (s) => s.maps.length > 0),
    factorySteps: count(steps, (s) => s.time !== null),
    foundInRaid: count(steps, (s) => s.foundInRaid),
    itemSteps: count(steps, (s) => s.items.length > 0),
    visitKeys: keyed("visit"),
    questItemKeys: keyed("findQuestItem"),
    plantKeys: keyed("plantItem", "plantQuestItem", "mark"),
    keyFinds: count(steps, (s) => s.kind === "findItem" && s.where === "unlisted"),
    gearSteps: count(steps, (s) => s.gear !== null),
    moneyRewards: count(quests, (q) => q.rewards.money.length > 0),
    standingRewards: count(quests, (q) => q.rewards.standing.length > 0),
    itemRewards: count(quests, (q) => q.rewards.items.length > 0),
    otherRewards: count(quests, (q) => q.rewards.other.length > 0),
    offerUnlocks: count(unlocks, (u) => "trader" in u),
    craftUnlocks: count(unlocks, (u) => "station" in u),
    opensTrader: count(quests, (q) => q.opensTrader !== null),
    given: count(quests, (q) => q.given.length > 0),
  };
}
