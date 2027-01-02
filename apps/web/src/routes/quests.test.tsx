// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  SnapshotVersionError,
  staticBuilderDataSource,
  type BuilderDataSource,
  type QuestData,
} from "@tarkov/data";
import { capturedBuilderData, capturedQuestData } from "../test/captured-data.js";
import { stubMatchMedia } from "../test/match-media.js";
import { LL2_PROFILE } from "../test/m4a1-24.js";
import { DESIGN_QUEST_LOG, setTestQuestLog } from "../test/quest-player.js";
import { renderRoute } from "../test/render-route.js";
import { setTestProfile } from "../test/saved-build.js";

/* What the page does with the rules' answers: which parts it shows, what a press changes, and where
 * focus goes. The answers are the rules' own tests'; layout and touch are `e2e/quests.spec.ts`'s. */

let data: QuestData;
let sourceOf: (quests: QuestData) => BuilderDataSource;
beforeAll(async () => {
  const { snapshot, prices } = await capturedBuilderData();
  data = await capturedQuestData();
  sourceOf = (quests) => staticBuilderDataSource(snapshot, prices, undefined, quests);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

async function open(quests = data, search = "") {
  const { router } = await renderRoute(`/quests${search}`, { builderData: sourceOf(quests) });
  await screen.findByRole("searchbox", { name: "Search all quests" });
  return Object.assign(userEvent.setup(), { router });
}
/** As the design's player: twenty quests, level 26, every trader at LL2. */
async function openAsPlayer(log: Parameters<typeof setTestQuestLog>[0] = {}, search = "") {
  setTestProfile(LL2_PROFILE);
  setTestQuestLog({ ...DESIGN_QUEST_LOG, ...log });
  return open(data, search);
}
const list = () => within(screen.getByRole("region", { name: "Quests" }));
const row = (name: string) =>
  list()
    .getAllByRole("button")
    .find((el) => el.id.startsWith("quest-") && el.querySelector("b")?.textContent === name)!;
const rows = () =>
  list()
    .getAllByRole("button")
    .filter((el) => el.id.startsWith("quest-"))
    .map((el) => el.querySelector("b")?.textContent);
const groups = () =>
  list()
    .getAllByRole("heading", { level: 2 })
    .map((el) => el.textContent);
const details = () => within(screen.getByRole("complementary", { name: "Chosen quest" }));
const message = () => screen.getByRole("status", { name: "What changed" });
const tab = (name: RegExp) =>
  within(screen.getByRole("group", { name: "Which quests" })).getByRole("button", { name });
const chip = (name: string) => screen.getByRole("button", { name });
const search = () => screen.getByRole("searchbox", { name: "Search all quests" });
const stored = (key: string) => JSON.parse(localStorage.getItem(key) ?? "null") as never;
const inPhone = async (work: () => Promise<void>) => {
  const media = stubMatchMedia(true);
  try {
    await work();
  } finally {
    media.restore();
  }
};

describe("with quests under way", () => {
  it("opens on the map with most to do, and the first quest there", async () => {
    await openAsPlayer();
    expect(chip("Customs 8")).toHaveAttribute("aria-pressed", "true");
    expect(groups()).toEqual([
      "On Customs 8",
      "On any map 3",
      "No raid needed 1",
      "On other maps 8",
    ]);
    expect(row("The Extortionist")).toHaveAttribute("aria-pressed", "true");
    expect(details().getByRole("heading", { name: "The Extortionist" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Take to Customs" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Dorm room 114 key/ })).toBeInTheDocument();
    expect(screen.queryByText("Add the quests you have in game")).not.toBeInTheDocument();
    expect(details().getByRole("link", { name: "Full guide on the wiki" })).toHaveAttribute(
      "href",
      "https://escapefromtarkov.fandom.com/wiki/The_Extortionist",
    );
  });

  it("helps with a gun to build", async () => {
    const user = await openAsPlayer();
    await user.click(row("Gunsmith - MP-133"));
    expect(details().getByRole("link", { name: /^Find a build: / })).toHaveAttribute(
      "href",
      "/builds",
    );
  });

  it("has a way from the chosen row to its details, which come after the whole list", async () => {
    const user = await openAsPlayer();
    await user.click(row("Farming"));
    await user.tab();
    expect(screen.getByRole("button", { name: "Go to details" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("complementary", { name: "Chosen quest" })).toHaveFocus();
    await user.tab();
    expect(details().getByRole("button", { name: "Mark done" })).toHaveFocus();
  });

  it("follows the map that is picked, and keeps it for the visit", async () => {
    const user = await openAsPlayer();
    await user.click(tab(/^Locked/));
    await user.click(chip("Reserve 5"));
    expect(tab(/^Your quests/)).toHaveAttribute("aria-pressed", "true");
    expect(groups()[0]).toBe("On Reserve 5");
    expect(screen.getByRole("heading", { name: "Take to Reserve" })).toBeInTheDocument();
    await act(() => user.router.navigate({ to: "/profile" }));
    await act(() => user.router.navigate({ to: "/quests" }));
    await screen.findByRole("searchbox", { name: "Search all quests" });
    expect(chip("Reserve 5")).toHaveAttribute("aria-pressed", "true");
    await user.click(chip("All maps 20"));
    expect(list().queryAllByRole("heading", { level: 2 })).toEqual([]);
    expect(rows()).toHaveLength(20);
  });

  it("goes from a thing to take to the quest that needs it", async () => {
    const user = await openAsPlayer();
    await user.type(search(), "gunsmith");
    await user.clear(search());
    await user.selectOptions(screen.getByRole("combobox", { name: "Trader" }), "Jaeger");
    await user.click(screen.getByRole("button", { name: /Tarcone Director's office key/ }));
    expect(details().getByRole("heading", { name: "Farming" })).toBeInTheDocument();
    await waitFor(() => expect(row("Farming")).toHaveFocus());
    expect(screen.getByRole("combobox", { name: "Trader" })).toHaveValue("");
  });

  it("shows six things to keep, then all", async () => {
    const user = await openAsPlayer();
    const more = screen.getByRole("button", { name: "Show all 9" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    await user.click(more);
    expect(screen.getByRole("button", { name: "Show fewer" })).toHaveFocus();
  });

  it("says so when nothing is needed or kept", async () => {
    setTestQuestLog({ active: ["big-sale"] });
    await open();
    expect(
      screen.getByText("Nothing special. Your quests on Interchange need no keys or items."),
    ).toBeInTheDocument();
    expect(screen.getByText("None of your quests need found-in-raid items.")).toBeInTheDocument();
  });
});

describe("steps", () => {
  it("are ticked and counted, with focus and the quest staying where they are", async () => {
    const user = await openAsPlayer();
    await user.click(row("Abandoned Cargo"));
    const step = details().getByRole("checkbox", { name: /^Mark any of the special TerraGroup/ });
    await user.click(step);
    expect(step).toBeChecked();
    expect(step).toHaveFocus();
    expect(groups()[0]).toBe("On Customs 8");
    expect(row("Abandoned Cargo")).toHaveAccessibleName(/Ready to hand in/);
    expect(chip("Customs 7")).toHaveAttribute("aria-pressed", "true");
    // Moving on puts it where it belongs.
    await user.click(row("Farming"));
    expect(groups()[0]).toBe("Ready to hand in 1");

    await user.click(row("Night Sweep"));
    const hooded = within(
      details().getByRole("group", { name: /^Locate and neutralize the hooded men/ }),
    );
    await user.click(hooded.getByRole("button", { name: "One more" }));
    expect(hooded.getByText("3/5")).toBeInTheDocument();
    for (let i = 0; i < 4; i++) await user.click(hooded.getByRole("button", { name: "One less" }));
    expect(hooded.getByText("0/5")).toBeInTheDocument();
    const less = hooded.getByRole("button", { name: "One less" });
    expect(less).toHaveAttribute("aria-disabled", "true");
    expect(less).toHaveFocus();
  });

  it("leave the map as it is when another has more to do", async () => {
    setTestQuestLog({ active: ["easy-money-part-1-pvp-zone", "protect-the-sky"] });
    const user = await open();
    expect(chip("Customs 1")).toHaveAttribute("aria-pressed", "true");
    const step = details().getByRole("checkbox");
    await user.click(step);
    expect(chip("Customs 0")).toHaveAttribute("aria-pressed", "true");
    expect(step).toHaveFocus();
    expect(screen.getByRole("heading", { name: "Take to Customs" })).toBeInTheDocument();
  });

  it("of a large sum are one tick", async () => {
    setTestQuestLog({ active: ["loyalty-buyout"] });
    const user = await open();
    const pay = details().getByRole("checkbox", { name: /1,?000,?000/ });
    await user.click(pay);
    expect(pay).toBeChecked();
    expect(Object.values(stored("tg:quest-log")["progress"])).toEqual([1_000_000]);
  });
});

describe("a change to the player's quests", () => {
  it("is told, takes focus, and can be undone", async () => {
    const user = await openAsPlayer();
    await user.click(details().getByRole("button", { name: "Mark done" }));
    expect(message()).toHaveTextContent("“The Extortionist” is done.");
    expect(message()).toHaveFocus();
    expect(tab(/^Your quests/)).toHaveTextContent("19");
    expect(stored("tg:player-profile")).toMatchObject({ completedQuests: ["the-extortionist"] });
    await user.click(within(message()).getByRole("button", { name: "Undo" }));
    expect(screen.queryByRole("status", { name: "What changed" })).not.toBeInTheDocument();
    expect(tab(/^Your quests/)).toHaveTextContent("20");
    await waitFor(() => expect(row("The Extortionist")).toHaveFocus());

    await user.click(details().getByRole("button", { name: "Remove" }));
    expect(message()).toHaveTextContent("Took “The Extortionist” off your list.");
    await user.click(within(message()).getByRole("button", { name: "Close" }));
    // It was the first, so now the one after it is.
    await waitFor(() => expect(document.querySelector("[data-list-row] button")).toHaveFocus());
  });

  it("changes one quest for a double click, and keeps showing it", async () => {
    const user = await openAsPlayer();
    await user.dblClick(details().getByRole("button", { name: "Mark done" }));
    expect(tab(/^Your quests/)).toHaveTextContent("19");
    expect(details().getByRole("heading", { name: "The Extortionist" })).toBeInTheDocument();
    expect(details().getByText("Skier, done")).toBeInTheDocument();
    await user.click(row("Farming"));
    await user.dblClick(details().getByRole("button", { name: "Remove" }));
    expect(tab(/^Your quests/)).toHaveTextContent("18");
    expect(tab(/^Done/)).toHaveTextContent("1");
    expect(details().getByRole("heading", { name: "Farming" })).toBeInTheDocument();
    await user.click(details().getByRole("button", { name: "Add to your quests" }));
    expect(tab(/^Your quests/)).toHaveTextContent("19");
  });

  it.each(["Mark done", "Remove"])(
    "stays on the map after “%s” when another has more to do",
    async (press) => {
      setTestQuestLog({
        active: [
          "abandoned-cargo",
          "setup",
          "the-survivalist-path-thrifty",
          "the-survivalist-path-tough-guy",
        ],
      });
      const user = await open();
      expect(chip("Customs 2")).toHaveAttribute("aria-pressed", "true");
      await user.click(details().getByRole("button", { name: press }));
      expect(chip("Customs 1")).toHaveAttribute("aria-pressed", "true");
      expect(chip("Woods 2")).toHaveAttribute("aria-pressed", "false");
    },
  );

  it("offers the quests it opened", async () => {
    setTestQuestLog({ active: ["chemical-part-4"] });
    const user = await open();
    await user.click(details().getByRole("button", { name: "Mark done" }));
    expect(message()).toHaveTextContent(/That fails “Out of Curiosity” and “Big Customer”/);
    await user.click(tab(/^Done/));
    expect(groups()).toEqual([expect.stringMatching(/^Done/), "Failed 2"]);
  });

  it("adds what finishing a quest opened in one go", async () => {
    setTestQuestLog({ active: ["the-punisher-part-1"] });
    const user = await open();
    await user.click(details().getByRole("button", { name: "Mark done" }));
    await user.click(within(message()).getByRole("button", { name: "Add it" }));
    expect(message()).toHaveTextContent(/^Added “The Punisher - Part 2”\./);
    expect(message()).toHaveFocus();
  });

  it("adds a locked quest from a search, and marks the earlier ones", async () => {
    const user = await openAsPlayer();
    await user.type(search(), "punisher part 3");
    await user.click(list().getByRole("button", { name: /^Add The Punisher - Part 3/ }));
    expect(message()).toHaveTextContent(/Marked 2 earlier quests done/);
    expect(row("The Punisher - Part 3")).toHaveAccessibleName(/Yours/);
    expect(stored("tg:player-profile")).toMatchObject({
      completedQuests: expect.arrayContaining(["the-punisher-part-1", "the-punisher-part-2"]) as [],
    });
  });

  it("shows what another tab stores", async () => {
    setTestQuestLog({ active: ["farming"] });
    await open();
    act(() => {
      setTestQuestLog({ active: ["farming", "big-sale"] });
      window.dispatchEvent(new StorageEvent("storage", { key: "tg:quest-log" }));
    });
    expect(rows()).toContain("Big Sale");
  });

  it("starts from what is stored, which this tab may not have heard of yet", async () => {
    setTestQuestLog({ active: ["farming"] });
    const user = await open();
    setTestQuestLog({ active: ["farming", "big-sale"] });
    await user.click(details().getByRole("button", { name: "Mark done" }));
    expect(stored("tg:quest-log")).toMatchObject({ active: ["big-sale"], heldDone: ["farming"] });
  });

  it("counts from what is stored too", async () => {
    setTestQuestLog({ active: ["night-sweep"] });
    const user = await open();
    const hooded = within(details().getByRole("group", { name: /^Locate and neutralize/ }));
    const id = Object.keys(DESIGN_QUEST_LOG.progress).find((key) =>
      data.quests
        .find(({ slug }) => slug === "night-sweep")!
        .steps.some(({ ids }) => ids.includes(key)),
    )!;
    setTestQuestLog({ active: ["night-sweep", "big-sale"], progress: { [id]: 3 } });
    await user.click(hooded.getByRole("button", { name: "One more" }));
    expect(stored("tg:quest-log")).toMatchObject({
      active: ["night-sweep", "big-sale"],
      progress: { [id]: 4 },
    });
  });

  it("shows a quest as failed when one it excludes was finished on another page", async () => {
    setTestQuestLog({ active: ["big-customer", "farming"], heldDone: ["chemical-part-4"] });
    const user = await open();
    expect(rows()).toEqual(["Farming"]);
    await user.click(tab(/^Done/));
    expect(groups()).toEqual(["Done 1", "Failed 1"]);
  });
});

describe("the list", () => {
  it("says what a locked quest needs, and goes to the quest in the way", async () => {
    const user = await openAsPlayer();
    await user.click(tab(/^Locked/));
    await user.click(row("The Punisher - Part 2"));
    await user.click(details().getByRole("button", { name: "“The Punisher - Part 1”" }));
    expect(details().getByRole("heading", { name: "The Punisher - Part 1" })).toBeInTheDocument();
    // Its own list, since a quest that isn't in the one shown would have no row.
    expect(tab(/^Could start/)).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(row("The Punisher - Part 1")).toHaveFocus());
  });

  it("names the quests a number is asked of", async () => {
    const user = await openAsPlayer();
    await user.type(search(), "golden swag");
    await user.click(row("Golden Swag"));
    const needs = within(details().getByRole("list", { name: "What it needs" }));
    expect(needs.getAllByRole("listitem").length).toBeGreaterThan(1);
  });

  it("searches names, traders and items, and nothing else is in the way", async () => {
    const user = await openAsPlayer();
    await user.type(search(), "graphics card");
    expect(screen.queryByRole("heading", { name: /^Take to/ })).not.toBeInTheDocument();
    expect(rows()).toEqual(expect.arrayContaining(["Semiconductor Crisis", "Farming"]));
    await user.clear(search());
    await user.type(search(), "([[.*");
    expect(screen.getByText(/^No quests match/)).toBeInTheDocument();
    await user.click(tab(/^Your quests/));
    expect(search()).toHaveValue("");
  });

  it("is of one trader when asked", async () => {
    const user = await openAsPlayer();
    await user.selectOptions(screen.getByRole("combobox", { name: "Trader" }), "Peacekeeper");
    expect(rows()).toEqual(["Peacekeeping Mission", "Special Equipment"]);
    await user.selectOptions(screen.getByRole("combobox", { name: "Trader" }), "Fence");
    expect(screen.getByText("Nothing here from Fence.")).toBeInTheDocument();
  });

  it("shows 40 of a long list, then all, and moves on to the first one added", async () => {
    setTestQuestLog({ active: data.quests.map((quest) => quest.slug) });
    const user = await open();
    expect(rows()).toHaveLength(40);
    await user.click(screen.getByRole("button", { name: `Show all ${data.quests.length}` }));
    expect(rows()).toHaveLength(data.quests.length);
    expect(row(rows()[40]!)).toHaveFocus();
  });

  it("opens details under the row where there is no room beside it", async () => {
    await inPhone(async () => {
      const user = await openAsPlayer();
      expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
      expect(row("Farming")).toHaveAttribute("aria-expanded", "false");
      await user.click(row("Farming"));
      expect(row("Farming")).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByRole("button", { name: "Mark done" })).toBeInTheDocument();
      await user.click(row("Farming"));
      expect(screen.queryByRole("button", { name: "Mark done" })).not.toBeInTheDocument();
    });
  });
});

describe("on a first visit", () => {
  it("says how to start, and offers the first quests", async () => {
    const user = await open();
    expect(
      screen.getByRole("heading", { name: "Add the quests you have in game" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Bring them in from TarkovTracker" })).toHaveAttribute(
      "href",
      "/profile",
    );
    expect(tab(/^Could start/)).toHaveAttribute("aria-pressed", "true");
    expect(rows()).toHaveLength(10);
    await user.click(list().getAllByRole("button", { name: /^Add / })[0]!);
    expect(
      screen.queryByRole("heading", { name: "Add the quests you have in game" }),
    ).not.toBeInTheDocument();
    // The next ones to add are still there.
    expect(tab(/^Could start/)).toHaveAttribute("aria-pressed", "true");
    expect(tab(/^Your quests/)).toHaveTextContent("1");
    // Coming back, as from an import, it opens on the player's own.
    await act(() => user.router.navigate({ to: "/profile" }));
    await act(() => user.router.navigate({ to: "/quests" }));
    await screen.findByRole("searchbox", { name: "Search all quests" });
    expect(tab(/^Your quests/)).toHaveAttribute("aria-pressed", "true");
    // A quest never makes a profile.
    expect(localStorage.getItem("tg:player-profile")).toBeNull();
  });
});

it("opens on the finished quests when there are no others", async () => {
  setTestQuestLog({ heldDone: data.quests.map((quest) => quest.slug) });
  await open();
  expect(tab(/^Done/)).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByText("Add the quests you have in game")).not.toBeInTheDocument();
});

describe("what it says about itself", () => {
  it("says levels aren't checked without a profile", async () => {
    await open();
    expect(screen.getByText(/^Your level isn’t set/)).toBeInTheDocument();
    expect(screen.getByText(/Builds and Ammo count everything as unlocked/)).toBeInTheDocument();
  });

  it("says what marking a quest done does in the profile's mode", async () => {
    await openAsPlayer();
    expect(screen.getByText(/Builds and Ammo count every quest as done/)).toBeInTheDocument();
    cleanup();
    setTestProfile({ ...LL2_PROFILE, mode: "advanced" });
    await open();
    expect(
      screen.getByText("Marking a quest done also updates what Builds and Ammo say you can buy."),
    ).toBeInTheDocument();
  });

  it("says when the browser doesn't keep a change", async () => {
    const user = await openAsPlayer();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(details().getByRole("button", { name: "Mark done" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/storage is full or turned off/);
    expect(message()).toHaveTextContent(/This isn’t saved, so it’s gone when you close the page\./);
    expect(tab(/^Your quests/)).toHaveTextContent("19");
    vi.restoreAllMocks();
    await user.click(within(message()).getByRole("button", { name: "Undo" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("a store that isn't as expected", () => {
  it("keeps what the data doesn't have, and doesn't count it", async () => {
    await openAsPlayer({ active: ["gone", "farming"], progress: { gone: 3 } });
    expect(tab(/^Your quests/)).toHaveTextContent("1");
    await userEvent.setup().click(details().getByRole("button", { name: "Mark done" }));
    expect(stored("tg:quest-log")).toMatchObject({ active: ["gone"], progress: { gone: 3 } });
  });

  it("starts empty from an entry it can't read", async () => {
    localStorage.setItem("tg:quest-log", "{");
    await open();
    expect(rows()).toHaveLength(10);
    expect(localStorage.getItem("tg:quest-log")).toBe("{");
  });
});

describe("data that doesn't load", () => {
  it("says so, and loads on another try", async () => {
    const good = sourceOf(data);
    let fails = true;
    const quests = () => (fails ? Promise.reject(new Error("The server said no.")) : good.quests());
    await renderRoute("/quests", { builderData: { ...good, quests } });
    expect(await screen.findByText("Check your connection, then try again.")).toBeInTheDocument();
    expect(screen.queryByText(/The server said no/)).not.toBeInTheDocument();
    fails = false;
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("searchbox")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Quests", level: 1 })).toHaveFocus();
  });

  it("asks for a reload when it is from another deploy", async () => {
    const quests = () => Promise.reject(new SnapshotVersionError(0));
    await renderRoute("/quests", { builderData: { ...sourceOf(data), quests } });
    expect(await screen.findByRole("button", { name: "Reload" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });
});

describe("from a link", () => {
  it("opens the quest on the map it names, and goes to its row", async () => {
    await openAsPlayer({}, "?quest=reserve-expert&map=reserve");
    expect(chip("Reserve 5")).toHaveAttribute("aria-pressed", "true");
    expect(row("Reserve Expert")).toHaveAttribute("aria-pressed", "true");
    expect(details().getByRole("heading", { name: "Reserve Expert" })).toBeInTheDocument();
    await waitFor(() => expect(row("Reserve Expert")).toHaveFocus());
  });

  it("opens the quest under its row on a phone", async () => {
    await inPhone(async () => {
      await openAsPlayer({}, "?quest=the-extortionist");
      expect(row("The Extortionist")).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByRole("button", { name: "Mark done" })).toBeInTheDocument();
    });
  });

  it("wins over what was kept for the visit, and can be followed on the page", async () => {
    const user = await openAsPlayer();
    await user.click(chip("Reserve 5"));
    await user.selectOptions(screen.getByRole("combobox", { name: "Trader" }), "Jaeger");
    const follow = (search: { quest?: string; map?: string }) =>
      act(() => user.router.navigate({ to: "/quests", search }));
    await follow({ quest: "the-extortionist", map: "customs" });
    expect(chip("Customs 8")).toHaveAttribute("aria-pressed", "true");
    expect(details().getByRole("heading", { name: "The Extortionist" })).toBeInTheDocument();
    await follow({ map: "reserve" });
    expect(chip("Reserve 5")).toHaveAttribute("aria-pressed", "true");
    await follow({ quest: "the-extortionist", map: "reserve" });
    expect(chip("All maps 20")).toHaveAttribute("aria-pressed", "true");
    expect(details().getByRole("heading", { name: "The Extortionist" })).toBeInTheDocument();
  });

  it("opens as ever when what it names isn't there", async () => {
    await openAsPlayer({}, "?quest=no-such-quest&map=no-such-map");
    expect(chip("Customs 8")).toHaveAttribute("aria-pressed", "true");
    expect(details().getByRole("heading", { name: "The Extortionist" })).toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });
});
