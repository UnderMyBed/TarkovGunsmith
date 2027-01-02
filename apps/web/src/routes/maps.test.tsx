// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import {
  SnapshotVersionError,
  staticBuilderDataSource,
  type BuilderDataSource,
  type MapData,
  type QuestLog,
} from "@tarkov/data";
import { capturedBuilderData, capturedMapData, capturedQuestData } from "../test/captured-data.js";
import { stubMatchMedia } from "../test/match-media.js";
import { LL2_PROFILE } from "../test/m4a1-24.js";
import { DESIGN_QUEST_LOG, setTestQuestLog } from "../test/quest-player.js";
import { renderRoute } from "../test/render-route.js";
import { setTestProfile } from "../test/saved-build.js";

/* What the page does with the rules' answers: what it opens on, what a press changes and keeps, and
 * where focus goes. The rules have their own tests; layout and touch are `e2e/maps.spec.ts`'s. */

let data: MapData;
let source: BuilderDataSource;
beforeAll(async () => {
  const { snapshot, prices } = await capturedBuilderData();
  data = await capturedMapData();
  const quests = await capturedQuestData();
  source = staticBuilderDataSource(snapshot, prices, undefined, quests, undefined, undefined, data);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

async function open(search = "") {
  const { router } = await renderRoute(`/maps${search}`, { builderData: source });
  await screen.findByRole("region", { name: "Lists" });
  return Object.assign(userEvent.setup(), { router });
}
/** As the design's player: twenty quests, level 26, every trader at LL2. */
async function openAsPlayer(search = "") {
  setTestProfile(LL2_PROFILE);
  setTestQuestLog(DESIGN_QUEST_LOG);
  return open(search);
}
const lists = () => within(screen.getByRole("region", { name: "Lists" }));
const map = () => within(screen.getByRole("region", { name: "Map" }));
const row = (name: string | RegExp) => lists().getByRole("button", { name });
const tab = (name: RegExp) => row(name);
const button = (name: string | RegExp) => screen.getByRole("button", { name });
/** With a key: what a pointer is nearest to takes a layout. */
async function pressMark(user: UserEvent, mark: HTMLElement) {
  mark.focus();
  await user.keyboard("{Enter}");
}
/** What another tab has stored. */
function fromAnotherTab(log: QuestLog) {
  setTestQuestLog(log);
  act(() => void window.dispatchEvent(new StorageEvent("storage", { key: "tg:quest-log" })));
}
const card = () => screen.queryByRole("group", { name: "Chosen on the map" });
const heading = () => screen.getByRole("heading", { level: 2 });
const kept = (key: string) => JSON.parse(localStorage.getItem(key) ?? "null") as never;
const CARGO = /The Extortionist: Locate and obtain the hidden valuable cargo/;
const steps = () => lists().getAllByRole("checkbox");

describe("what it opens on", () => {
  it("is the map with most of the player's quests, and what to do there", async () => {
    await openAsPlayer();
    expect(heading()).toHaveTextContent("Customs");
    expect(button("Customs 8 quests")).toHaveAttribute("aria-pressed", "true");
    expect(button("Reserve 5")).toHaveAttribute("aria-pressed", "false");
    expect(tab(/^Quests 8/)).toHaveAttribute("aria-pressed", "true");
    expect(row(CARGO)).toHaveTextContent("1");
    expect(row(CARGO)).toHaveTextContent("Needs “Unknown key”");
    expect(lists().getByRole("heading", { name: "Anywhere on Customs" })).toBeInTheDocument();
  });

  it("says which Ground Zero it shows by the level, whether there are quests or not", async () => {
    setTestProfile({ ...LL2_PROFILE, level: 12 });
    const user = await open();
    await user.click(button(/^Ground Zero/));
    expect(screen.getByText(/^Below level 21 you play an easier version/)).toBeInTheDocument();
  });

  it("is Ground Zero and its ways out on a first visit, with a link to add quests", async () => {
    const user = await open();
    expect(heading()).toHaveTextContent("Ground Zero");
    expect(screen.getByText(/Below that you play an easier one/)).toBeInTheDocument();
    expect(tab(/^Ways out/)).toHaveAttribute("aria-pressed", "true");
    await user.click(tab(/^Quests/));
    expect(lists().getByRole("link", { name: "Add your quests" })).toHaveAttribute(
      "href",
      "/quests",
    );
  });

  it("is what was kept from last time", async () => {
    const user = await openAsPlayer();
    await user.click(button("Woods 3"));
    await user.click(button("PvE"));
    await user.click(button(/^Locked doors/));
    await user.click(tab(/^Ways out/));
    await user.click(row("Scav"));
    cleanup();
    await openAsPlayer();
    expect(heading()).toHaveTextContent("Woods");
    expect(button("PvE")).toHaveAttribute("aria-pressed", "true");
    expect(button(/^Locked doors/)).toHaveAttribute("aria-pressed", "true");
    expect(kept("tg:maps")).toMatchObject({ map: "woods", mode: "pve", side: "scav" });
  });

  it("is PvP once the mode kept isn't played any more", async () => {
    localStorage.setItem("tg:maps", JSON.stringify({ mode: "season" }));
    const maps = () => Promise.resolve({ ...data, gameModes: ["pvp", "pve"] as const });
    await renderRoute("/maps", { builderData: { ...source, maps } });
    expect(await screen.findByRole("button", { name: "PvP" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByRole("button", { name: "Season" })).toBeNull();
  });

  it("works with a browser that keeps nothing", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    const user = await open();
    await user.click(button("Customs"));
    expect(heading()).toHaveTextContent("Customs");
  });
});

describe("ticking a step", () => {
  it("writes the quest log, keeps its number, and can be undone from the list", async () => {
    const user = await openAsPlayer();
    const before = steps().length;
    const places = () => map().getAllByRole("button", { name: /^Places? \d/ }).length;
    const all = places();
    await user.click(lists().getByRole("checkbox", { name: CARGO }));
    expect(lists().getByRole("checkbox", { name: CARGO })).toBeChecked();
    expect(steps()).toHaveLength(before);
    expect(places()).toBe(all - 1);
    expect(row(/Locate the messenger/)).toHaveTextContent(/^2/);
    const log: { progress: Record<string, number> } = kept("tg:quest-log");
    expect(Object.keys(log.progress)).toHaveLength(
      Object.keys(DESIGN_QUEST_LOG.progress).length + 1,
    );
    await user.click(lists().getByRole("checkbox", { name: CARGO }));
    expect(kept("tg:quest-log")).toMatchObject({ progress: DESIGN_QUEST_LOG.progress });
    expect(row(CARGO)).toHaveTextContent(/^1/);
  });

  it("starts from what another tab has saved since", async () => {
    const user = await openAsPlayer();
    setTestQuestLog({ ...DESIGN_QUEST_LOG, progress: { elsewhere: 1 } });
    await user.click(lists().getByRole("checkbox", { name: CARGO }));
    expect(kept("tg:quest-log")).toMatchObject({ progress: { elsewhere: 1 } });
  });

  it("gives a step done before the visit a number once it is unticked", async () => {
    const user = await openAsPlayer();
    const camera = lists().getByRole("checkbox", { name: /first WI-FI Camera/ });
    expect(camera).toBeChecked();
    expect(lists().queryByRole("button", { name: /first WI-FI Camera/ })).toBeNull();
    await user.click(camera);
    expect(row(/first WI-FI Camera/)).toHaveTextContent(/^\d+/);
  });

  it("closes the card once its place has nothing left", async () => {
    const user = await openAsPlayer();
    await pressMark(user, map().getByRole("button", { name: /^Place 1\./ }));
    await user.click(within(card()!).getByRole("checkbox", { name: CARGO }));
    expect(card()).toBeNull();
  });
});

describe("what another tab does to a step", () => {
  const camera = /first WI-FI Camera/;
  it("gives one undone there its number back", async () => {
    await openAsPlayer();
    expect(lists().queryByRole("button", { name: camera })).toBeNull();
    fromAnotherTab({ ...DESIGN_QUEST_LOG, progress: {} });
    expect(row(camera)).toHaveTextContent(/^\d+/);
  });

  it("leaves the card on the place that was chosen when numbers change", async () => {
    const user = await openAsPlayer();
    await pressMark(user, map().getByRole("button", { name: /^Place 9\./ }));
    const before = card()!.textContent.replace(/^\d+/, "");
    fromAnotherTab({ ...DESIGN_QUEST_LOG, progress: {} });
    expect(card()!.textContent.replace(/^\d+/, "")).toBe(before);
    expect(card()).not.toHaveTextContent(/^9/);
  });
});

it("a choice made here leaves the ones another tab made", async () => {
  const user = await openAsPlayer();
  localStorage.setItem("tg:maps", JSON.stringify({ map: "woods", side: "scav" }));
  await user.click(button(/^Locked doors/));
  expect(kept("tg:maps")).toMatchObject({ map: "woods", side: "scav", layers: { locks: true } });
});

describe("the floor shown", () => {
  const isOn = (name: string) => button(name).getAttribute("aria-pressed") === "true";
  async function onReserve() {
    const user = await openAsPlayer();
    await user.click(button("Reserve 5"));
    await user.click(tab(/^Ways out/));
    return user;
  }

  it("is the one before once the card is closed", async () => {
    const user = await onReserve();
    expect(isOn("All floors")).toBe(true);
    await user.click(row(/^D-2/));
    expect(isOn("Bunkers")).toBe(true);
    await user.click(within(card()!).getByRole("button", { name: "Close" }));
    expect(isOn("All floors")).toBe(true);
  });

  it("stays the one the player chose since, which closes the card", async () => {
    const user = await openAsPlayer();
    await user.click(tab(/^Ways out/));
    await user.click(row(/^ZB-1013/));
    await user.click(button("2nd floor"));
    expect(card()).toBeNull();
    expect(isOn("2nd floor")).toBe(true);
  });

  it("is all of them with the whole map", async () => {
    const user = await onReserve();
    await user.click(button("Bunkers"));
    await user.click(button("Show the whole map"));
    expect(isOn("All floors")).toBe(true);
  });
});

it("choosing a side shows the ways out it changes", async () => {
  const user = await openAsPlayer();
  await user.click(tab(/^Ways out/));
  const exits = () => screen.getAllByRole("button", { name: /^Ways out/ });
  const layer = exits().find((one) => one.closest('[aria-label="Show on the map"]'))!;
  await user.click(layer);
  expect(layer).toHaveAttribute("aria-pressed", "false");
  await user.click(row("Scav"));
  expect(layer).toHaveAttribute("aria-pressed", "true");
});

it("says so on the map when its drawing doesn't load", async () => {
  await openAsPlayer();
  const before = steps().length;
  fireEvent.error(document.querySelector('img[src^="/maps/customs"]')!);
  expect(screen.getByRole("status")).toHaveTextContent(
    "The drawing didn’t load. The places below are still right.",
  );
  expect(steps()).toHaveLength(before);
});

it("Terminal in the season has no note about ways out it doesn't list", async () => {
  const user = await openAsPlayer();
  await user.click(button("Season"));
  await user.click(tab(/^Ways out/));
  expect(lists().getByText(/Co-op ways out are closed/)).toBeInTheDocument();
  await user.selectOptions(
    screen.getAllByRole("combobox", { name: "Another map" })[0]!,
    "Terminal",
  );
  expect(lists().getByText(/doesn’t list the ways out/)).toBeInTheDocument();
  expect(lists().queryByText(/Co-op ways out are closed/)).toBeNull();
});

describe("choosing something", () => {
  it("has only the tick to press for a step on the card", async () => {
    const user = await openAsPlayer();
    await user.click(row(CARGO));
    const buttons = within(card()!).getAllByRole("button");
    expect(buttons.map((one) => one.getAttribute("aria-label"))).toEqual(["Close"]);
    expect(within(card()!).getByRole("checkbox", { name: CARGO })).toBeInTheDocument();
  });

  it("shows it on the map with its layer off, and again closes it", async () => {
    const user = await openAsPlayer();
    await user.click(button("Your quests"));
    expect(map().queryByRole("button", { name: /^Place/ })).toBeNull();
    await user.click(row(CARGO));
    expect(map().getByRole("button", { name: /^Place 1\./ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(within(card()!).getByText("The Extortionist")).toBeInTheDocument();
    await user.click(row(CARGO));
    expect(card()).toBeNull();
  });

  it("closes with Escape and gives focus back to what opened it", async () => {
    const user = await openAsPlayer();
    await user.click(row(CARGO));
    await user.click(within(card()!).getByRole("button", { name: "Close" }));
    expect(card()).toBeNull();
    expect(row(CARGO)).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(card()).not.toBeNull();
    await user.keyboard("{Escape}");
    expect(card()).toBeNull();
    expect(row(CARGO)).toHaveFocus();
  });

  it("names a way out's switches, in the order to use them", async () => {
    const user = await openAsPlayer();
    await user.click(button("Reserve 5"));
    await user.click(tab(/^Ways out/));
    await user.click(row(/^D-2/));
    expect(map().getByText("1. Power lever")).toBeInTheDocument();
    expect(map().getByText("2. Button")).toBeInTheDocument();
    expect(card()).toHaveTextContent("Pull the power lever, then press the button. Bunkers");
  });

  it("is over when the mode changes", async () => {
    const user = await openAsPlayer();
    await user.click(tab(/^Bosses/));
    await user.click(row(/^Reshala/));
    expect(card()).toHaveTextContent("60% to be in your raid");
    await user.click(button("Season"));
    expect(card()).toBeNull();
  });
});

describe("the lists", () => {
  it("have other ways out for a Scav and in the season", async () => {
    const user = await openAsPlayer();
    await user.click(tab(/^Ways out/));
    expect(row(/Boiler Room Basement/)).toBeInTheDocument();
    await user.click(button("Season"));
    expect(lists().queryByRole("button", { name: /Boiler Room Basement/ })).toBeNull();
    expect(lists().getByText(/Co-op ways out are closed this season/)).toBeInTheDocument();
    await user.click(button("PvP"));
    expect(row(/^ZB-1013/)).toBeInTheDocument();
    await user.click(row("Scav"));
    expect(lists().queryByRole("button", { name: /^ZB-1013/ })).toBeNull();
  });

  it("have what to take, with the quest it is for", async () => {
    const user = await openAsPlayer();
    await user.click(tab(/^Take 7/));
    expect(lists().getByText("Dorm room 114 key")).toBeInTheDocument();
    expect(lists().getByRole("heading", { name: "To open more ways out" })).toBeInTheDocument();
    expect(lists().getByText("Green flare")).toBeInTheDocument();
  });

  it("have night's own bosses on Factory", async () => {
    const user = await openAsPlayer();
    await user.click(button("Factory 1"));
    await user.click(tab(/^Bosses/));
    expect(lists().queryByText("Cultist Priest")).toBeNull();
    await user.click(button("Night"));
    expect(lists().getByText("Cultist Priest")).toBeInTheDocument();
  });

  it("are all there is for a map without a drawing, with nothing to press", async () => {
    const user = await openAsPlayer();
    const [others] = screen.getAllByRole("combobox", { name: "Another map" });
    await user.selectOptions(others!, "The Labyrinth");
    expect(screen.queryByRole("region", { name: "Map" })).toBeNull();
    expect(screen.getByText(/no drawing of The Labyrinth/)).toBeInTheDocument();
    expect(tab(/^Ways out/)).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: "Bosses" })).toBeInTheDocument();
    expect(lists().queryByRole("button", { name: /Ariadne/ })).toBeNull();
    expect(screen.queryByText(/Shebuka/)).toBeNull();
    // Back on one with quests, the quests are back too.
    await user.click(button(/^Customs 8/));
    expect(tab(/^Quests/)).toHaveAttribute("aria-pressed", "true");
  });

  it("keep the order of the maps when a count changes", async () => {
    const user = await openAsPlayer();
    const order = () =>
      screen
        .getAllByRole("button")
        .map((el) => el.textContent)
        .filter((text) => /^(Customs|Reserve|Streets|Shoreline)/.test(text))
        .map((text) => text.replace(/ ?\d.*/, ""));
    const before = order();
    fromAnotherTab({ ...DESIGN_QUEST_LOG, active: ["hot-wheels"] });
    await user.click(button(/^Reserve/));
    expect(order()).toEqual(before);
  });
});

it("the big map is a dialog with the rest of the page out of reach", async () => {
  const user = await openAsPlayer();
  await user.click(button("Make the map bigger"));
  const dialog = screen.getByRole("dialog", { name: "Map of Customs" });
  expect(dialog).toHaveAttribute("aria-modal", "true");
  expect(
    screen.getByRole("region", { name: "Lists", hidden: true }).closest("[inert]"),
  ).not.toBeNull();
  expect(button("Close the big map")).toHaveFocus();
  expect(document.documentElement.style.overflow).toBe("hidden");
  await pressMark(user, within(dialog).getByRole("button", { name: /^Place 1\./ }));
  await user.keyboard("{Escape}");
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(document.querySelector("[inert]")).toBeNull();
  expect(document.documentElement.style.overflow).toBe("");
  expect(button("Make the map bigger")).toHaveFocus();
});

it("has floors as a list on a phone", async () => {
  const media = stubMatchMedia(true);
  try {
    const user = await openAsPlayer();
    await user.selectOptions(screen.getByRole("combobox", { name: "Floor" }), "2nd floor");
    expect(screen.getByRole("combobox", { name: "Floor" })).toHaveDisplayValue("2nd floor");
  } finally {
    media.restore();
  }
});

describe("when the data doesn't load", () => {
  it("says so, and loads it on another try", async () => {
    const maps = vi.fn(() => source.maps()).mockRejectedValueOnce(new Error("offline"));
    await renderRoute("/maps", { builderData: { ...source, maps } });
    await userEvent.click(await screen.findByRole("button", { name: /try again/i }));
    expect(await screen.findByRole("region", { name: "Map" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveFocus());
  });

  it("asks for a reload after an update of the site", async () => {
    const maps = () => Promise.reject(new SnapshotVersionError(0));
    await renderRoute("/maps", { builderData: { ...source, maps } });
    expect(await screen.findByText(/The site was updated/)).toBeInTheDocument();
  });
});

describe("from a link", () => {
  it("opens on the map it names and keeps it, as if it was picked", async () => {
    localStorage.setItem("tg:maps", JSON.stringify({ map: "woods", mode: "pve" }));
    const user = await openAsPlayer("?map=reserve");
    expect(heading()).toHaveTextContent("Reserve");
    expect(tab(/^Quests 5/)).toHaveAttribute("aria-pressed", "true");
    expect(kept("tg:maps")).toMatchObject({ map: "reserve", mode: "pve" });
    await act(() => user.router.navigate({ to: "/maps", search: { map: "factory" } }));
    expect(heading()).toHaveTextContent("Factory");
    await act(() => user.router.navigate({ to: "/maps" }));
    expect(heading()).toHaveTextContent("Factory");
  });

  it("opens as ever for a map there isn't", async () => {
    localStorage.setItem("tg:maps", JSON.stringify({ map: "woods" }));
    await openAsPlayer("?map=no-such-map");
    expect(heading()).toHaveTextContent("Woods");
    expect(kept("tg:maps")).toMatchObject({ map: "woods" });
  });
});
