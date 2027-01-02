// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  staticBuilderDataSource,
  type BuilderDataSource,
  type MapData,
  type QuestData,
} from "@tarkov/data";
import {
  capturedBuilderData,
  capturedMapData,
  capturedQuestData,
} from "../../test/captured-data.js";
import { stubMatchMedia } from "../../test/match-media.js";
import { DESIGN_QUEST_LOG } from "../../test/quest-player.js";
import { renderPage } from "../../test/render-page.js";
import { questBook } from "../quests/book.js";
import { at, makeQuest, makeStep } from "../quests/testing.js";
import { questView, type QuestView } from "../quests/view.js";
import { viewOf } from "../maps/testing.js";
import { HomeRaid } from "./raid-panel.js";

let maps: MapData;
let quests: QuestData;
let newVisit: () => BuilderDataSource;
beforeAll(async () => {
  const [{ snapshot, prices }, ...data] = await Promise.all([
    capturedBuilderData(),
    capturedMapData(),
    capturedQuestData(),
  ]);
  [maps, quests] = data;
  newVisit = () => staticBuilderDataSource(snapshot, prices);
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const player = (active = DESIGN_QUEST_LOG.active) =>
  questView(at(questBook(quests), { active, progress: DESIGN_QUEST_LOG.progress }));
const show = (view: QuestView = player(), visit = newVisit()) =>
  renderPage(<HomeRaid maps={maps} view={view} />, { builderData: visit });

const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const panel = () => within(screen.getByRole("region", { name: "Next raid" }));
const links = () => screen.getAllByRole("link").map((link) => link.getAttribute("href"));
const pins = (container: HTMLElement) =>
  [...container.querySelectorAll("[data-pin]")].map((pin) => pin.textContent);
const numbers = (container: HTMLElement) =>
  [...container.querySelectorAll("[data-number]")].map((one) => one.textContent);

describe("the next raid", () => {
  it("is on the map with the most quests, as designed", async () => {
    const { container } = await show();
    expect(title()).toBe("Next raid: Customs");
    expect(screen.getByText(/^8 of your 20 quests/)).toHaveTextContent(
      "8 of your 20 quests are here, more than on any other map.",
    );
    expect(numbers(container)).toEqual(["1", "2", "3", "4", "5"]);
    expect(pins(container).sort()).toEqual(["1", "2", "2", "2, 4", "3", "5"]);
    expect(panel().getByRole("heading", { name: "Anywhere on this map" })).toBeVisible();
    expect(
      panel().getByText("On any map: Chemical - Part 1, Semiconductor Crisis, Special Equipment"),
    ).toBeVisible();
    expect(panel().getByText("Map from tarkov.dev, CC BY-NC-SA 4.0, changed")).toBeVisible();
    expect(panel().getByText("Dorms, New Gas Station or Stronghold")).toBeVisible();
    expect(panel().getByText("WI-FI Camera ×2")).toBeVisible();
    expect(screen.queryByText(/Gunsmith|Santa/)).toBeNull();
  });

  it("says what is missing without the maps, and keeps no room for it with them", async () => {
    const view = player();
    const { container } = await renderPage(
      <HomeRaid maps={null} trouble={<p>No map</p>} view={view} />,
      { builderData: newVisit() },
    );
    expect(title()).toBe("Next raid: Customs");
    expect(panel().getByText("The Extortionist", { selector: "b" })).toBeVisible();
    expect(panel().getByText("No map")).toBeVisible();
    expect(numbers(container)).toEqual([]);
    cleanup();
    await renderPage(<HomeRaid maps={maps} trouble={false} view={view} />, {
      builderData: newVisit(),
    });
    for (const cell of screen.getByRole("region", { name: "Next raid" }).children) {
      expect(cell).not.toBeEmptyDOMElement();
    }
  });

  it("opens what each row names", async () => {
    await show();
    expect(panel().getByRole("link", { name: /^Farming Obtain/ })).toHaveAttribute(
      "href",
      "/quests?quest=farming&map=customs",
    );
    expect(panel().getByRole("link", { name: /^Dorm room 114 key/ })).toHaveAttribute(
      "href",
      "/quests?quest=pharmacist&map=customs",
    );
    expect(panel().getByRole("link", { name: "All 20 quests" })).toHaveAttribute("href", "/quests");
    for (const name of ["Open the map", "Customs map, with 6 places to go"]) {
      expect(panel().getByRole("link", { name })).toHaveAttribute("href", "/maps?map=customs");
    }
  });

  it("goes to the map picked, and keeps it for the visit", async () => {
    const visit = newVisit();
    const user = userEvent.setup();
    await show(player(), visit);
    await user.click(screen.getByRole("button", { name: "Factory 1" }));
    expect(title()).toBe("Next raid: Factory");
    expect(screen.getByRole("button", { name: "Factory 1" })).toHaveFocus();
    expect(screen.getByRole("combobox", { name: "Choose a map" })).toHaveValue("factory");
    cleanup();
    await show(player(), visit);
    expect(title()).toBe("Next raid: Factory");
    cleanup();
    // Another visit, and a map the player has nothing left to do on.
    await show();
    expect(title()).toBe("Next raid: Customs");
    cleanup();
    await show(player(["big-sale"]), visit);
    expect(title()).toBe("Next raid: Interchange");
  });

  it("can be picked from a list", async () => {
    await show();
    const list = screen.getByRole("combobox", { name: "Choose a map" });
    expect(within(list).getAllByRole("option")[0]).toHaveTextContent("Customs, 8 quests");
    expect(within(list).getAllByRole("option").at(-1)).toHaveTextContent("Factory, 1 quest");
    await userEvent.selectOptions(list, "woods");
    expect(title()).toBe("Next raid: Woods");
  });

  it("has no picture without a place to go, and says which bosses are there at night", async () => {
    const { container } = await show(player(["night-sweep"]));
    await userEvent.selectOptions(screen.getByRole("combobox"), "factory");
    expect(container.querySelector("img[src^='/maps/']")).toBeNull();
    expect(
      panel().getByText("Bosses: Tagilla 35% (60% at night), Cultist Priest 8% at night"),
    ).toBeVisible();
    expect(panel().getByText("Nothing that we know of.")).toBeVisible();
    expect(panel().queryByText("Anywhere on this map")).toBeNull();
    expect(screen.getByText("Your only quest is here.")).toBeVisible();
  });

  it("has bosses in a sentence and every step left with few quests", async () => {
    await show(player(["courtesy-visit", "big-sale"]));
    await userEvent.selectOptions(screen.getByRole("combobox"), "shoreline");
    expect(panel().getByText(/^Bosses: Russian Armed Forces 100%, Sanitar 60%/)).toBeVisible();
    expect(panel().getAllByText(/^Locate the .* in the abandoned village/)).toHaveLength(3);
    expect(panel().queryByText(/steps$/)).toBeNull();
  });

  it("has the bosses of the mode the Maps page keeps", async () => {
    localStorage.setItem("tg:maps", JSON.stringify({ mode: "pve" }));
    await show(player(["big-sale"]));
    expect(panel().getByText(/Killa 75%/)).toBeVisible();
  });

  it("does without a drawing that didn't load", async () => {
    const { container } = await show();
    fireEvent.error(container.querySelector("img[src^='/maps/']")!);
    expect(pins(container)).toEqual([]);
    expect(panel().getByText(/^Bosses: Reshala 60%/)).toBeVisible();
  });

  it("starts with what to do on a phone, with a way to the map", async () => {
    const media = stubMatchMedia(true);
    try {
      const { container } = await show();
      const href = panel().getByRole("link", { name: "See the map" }).getAttribute("href")!;
      expect(container.querySelector(href)).toContainElement(
        panel().getByRole("link", { name: /^Customs map/ }),
      );
      expect(links().indexOf("/maps?map=customs")).toBeGreaterThan(
        links().lastIndexOf("/quests?quest=provide-viewership&map=customs"),
      );
    } finally {
      media.restore();
    }
  });
});

describe("many quests on a map", () => {
  it("shows eight until asked for all, and their numbers on the map", async () => {
    const onCustoms = quests.quests
      .filter((quest) => quest.faction === null)
      .filter(({ steps }) => steps.some((s) => s.maps.includes("customs") && !s.optional))
      .slice(0, 12)
      .map(({ slug }) => slug);
    const { container } = await show(player(onCustoms));
    await userEvent.selectOptions(screen.getByRole("combobox"), "customs");
    /** The quests under "Do here". */
    const rows = () =>
      panel()
        .getByRole("heading", { name: "Do here" })
        .closest("div")!
        .parentElement!.querySelectorAll("li").length;
    const highest = () =>
      Math.max(...pins(container).flatMap((pin) => pin.split(", ").map(Number)));
    expect(rows()).toBe(8);
    expect(highest()).toBe(numbers(container).length);

    const button = screen.getByRole("button", { name: "Show all 12 quests" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(button);
    expect(rows()).toBe(12);
    expect(highest()).toBe(numbers(container).length);
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveTextContent("Show fewer");
  });
});

describe("quests on no particular map", () => {
  it("are listed, without maps to pick", async () => {
    await show(player(["chemical-part-1", "gunsmith-mp-133", "special-equipment"]));
    expect(title()).toBe("Your quests");
    expect(
      screen.getByText("2 of your 3 quests need a raid, but no particular map."),
    ).toBeVisible();
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.queryByText(/Gunsmith/)).toBeNull();
    expect(links()).toContain("/quests?quest=chemical-part-1");
  });

  it("says when none needs a raid", async () => {
    await show(player(["gunsmith-mp-133"]));
    expect(title()).toBe("Your quests");
    expect(screen.getByText("Your only quest doesn’t need a raid.")).toBeVisible();
    expect(links()).toEqual(["/quests"]);
  });

  it("says when the data doesn't name the map", async () => {
    await show(viewOf([makeQuest("a", { steps: [makeStep("look")] })]));
    expect(screen.getByRole("heading", { name: "Map not listed" })).toBeVisible();
    expect(links()).toContain("/quests?quest=a");
  });
});
