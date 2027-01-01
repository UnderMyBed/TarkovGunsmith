import type { QuestLog } from "@tarkov/data";

/**
 * The quests of the design's player, who is level 26 with every trader at LL2: twenty under way,
 * with some of their steps done. Every one is in the committed captures.
 */
export const DESIGN_QUEST_LOG: QuestLog = {
  version: 1,
  faction: null,
  active: [
    "the-extortionist",
    "chemical-part-1",
    "abandoned-cargo",
    "pharmacist",
    "farming",
    "provide-viewership",
    "shooter-born-in-heaven",
    "peacekeeping-mission",
    "night-sweep",
    "pyramid-scheme",
    "pets-wont-need-it",
    "house-arrest-usec",
    "reserve-expert",
    "disease-history",
    "hot-wheels",
    "courtesy-visit",
    "big-sale",
    "semiconductor-crisis",
    "special-equipment",
    "gunsmith-mp-133",
  ],
  failed: [],
  progress: {
    "5979fc2686f77426d702a0f2": 1, // Chemical - Part 1
    "6a574fe188bf38e4f6c954f6": 1, // Abandoned Cargo
    "6a574ff13e5804d879146872": 1, // Abandoned Cargo
    "5c137f5286f7747ae267d8a3": 2, // Shooter Born in Heaven
    "5c1b713486f77413bc250406": 7, // Peacekeeping Mission
    "675c1c87caddcfa893af10e9": 1, // Provide Viewership
    "676047054c9696a7d071bc08": 1, // Provide Viewership
    "6572e876dc0d635f633a5718": 1, // Pyramid Scheme
    "6573058d6a542c099ce5d92b": 1, // Pyramid Scheme
    "65730579d50436e87723dae4": 1, // Pyramid Scheme
    "608bd0a053b9dd01a116f474": 1, // Reserve Expert
    "5ac5084d86f7740bde1b0031": 3, // Semiconductor Crisis
    "6a5abd63b45ef5b1a87b8273": 2, // Night Sweep
  },
  heldDone: [],
};

/** Stores the player's quests, as the site would. */
export function setTestQuestLog(log: Partial<QuestLog>): void {
  const none = { version: 1, faction: null, active: [], failed: [], progress: {}, heldDone: [] };
  localStorage.setItem("tg:quest-log", JSON.stringify({ ...none, ...log }));
}
