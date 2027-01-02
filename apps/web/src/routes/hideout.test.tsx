// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  clearPlayerProfile,
  SnapshotVersionError,
  staticBuilderDataSource,
  type BuilderDataSource,
  type HideoutLog,
  type LivePrices,
} from "@tarkov/data";
import {
  counts,
  DATA,
  DESIGN_GATE,
  DESIGN_LEVELS,
  DESIGN_LOG,
  craft,
  logOf,
  PRICES,
} from "../features/hideout/testing.js";
import { capturedBuilderData, capturedQuestData } from "../test/captured-data.js";
import { stubMatchMedia } from "../test/match-media.js";
import { setTestQuestLog } from "../test/quest-player.js";
import { renderRoute } from "../test/render-route.js";
import { setTestProfile } from "../test/saved-build.js";

/* What the page does with the rules' answers: which parts it shows, what a press changes, and where
 * focus goes. The answers are the rules' own tests'; layout and touch are `e2e/hideout.spec.ts`'s. */

const LIVE: LivePrices = {
  table: PRICES,
  asOf: "2026-12-30T00:00:00.000Z",
  fetchedAt: Date.parse("2026-12-30T00:00:00.000Z"),
};

let good: BuilderDataSource;
beforeAll(async () => {
  const { snapshot, prices } = await capturedBuilderData();
  const quests = await capturedQuestData();
  good = staticBuilderDataSource(snapshot, prices, undefined, quests, DATA, LIVE);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

const setLog = (log: HideoutLog) => localStorage.setItem("tg:hideout", JSON.stringify(log));
const stored = () => JSON.parse(localStorage.getItem("tg:hideout") ?? "null") as HideoutLog;

async function open(over: Partial<BuilderDataSource> = {}, search = "") {
  const { router } = await renderRoute(`/hideout${search}`, { builderData: { ...good, ...over } });
  await screen.findByRole("searchbox");
  return Object.assign(userEvent.setup(), { router });
}
/** As the design's player, or with another hideout. */
async function openAsPlayer(log = DESIGN_LOG, over: Partial<BuilderDataSource> = {}, search = "") {
  setTestProfile(DESIGN_GATE);
  setLog(log);
  return open(over, search);
}
async function awayAndBack({ router }: Awaited<ReturnType<typeof open>>) {
  await act(() => router.navigate({ to: "/profile" }));
  await act(() => router.navigate({ to: "/hideout" }));
  await screen.findByRole("searchbox");
}

const view = (name: string) =>
  within(screen.getByRole("group", { name: "Show" })).getByRole("button", { name });
const list = (name = "Upgrades") => within(screen.getByRole("region", { name }));
const row = (id: string) => document.getElementById(`hideout-${id}`)!;
const rows = (name?: string) =>
  list(name)
    .getAllByRole("button")
    .filter((el) => /^hideout-(upgrade|craft|item)-/.test(el.id))
    .map((el) => el.querySelector("b")!.parentElement!.textContent);
const details = () => within(screen.getByRole("complementary", { name: "Details" }));
const message = () => screen.getByLabelText("What changed");
const undo = () => within(message()).getByRole("button", { name: "Undo" });
const tiles = (name: string) => within(screen.getByRole("region", { name }));
const goal = () => screen.getByRole("combobox", { name: "Aim for one station" });
const count = (item: string) => screen.getByRole("textbox", { name: `${item}, how many you have` });
const scope = (name: RegExp) => screen.getByRole("button", { name });
const inPhone = async (work: () => Promise<void>) => {
  const media = stubMatchMedia(true);
  try {
    await work();
  } finally {
    media.restore();
  }
};

describe("on a first visit", () => {
  it("asks for the levels, then shows the upgrades", async () => {
    const user = await open();
    const setup = screen.getByRole("region", { name: "Set what you have built" });
    expect(within(setup).getByRole("link", { name: "Import from TarkovTracker" })).toHaveAttribute(
      "href",
      "/profile",
    );
    await user.click(within(setup).getByRole("button", { name: "Generator level 2" }));
    expect(stored().levels).toMatchObject({ generator: 2, security: 1, vents: 1 });
    // The button that was pressed stays, so focus does too, and the message is read out.
    expect(screen.getByRole("button", { name: "Generator level 2" })).toHaveFocus();
    expect(screen.getAllByRole("status").map((el) => el.textContent)).toContainEqual(
      expect.stringMatching(/^Generator set to level 2\. Set /),
    );
    // Setting one doesn't change what the page is for.
    expect(screen.getByRole("region", { name: "Set what you have built" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show my upgrades" }));
    expect(screen.getByRole("heading", { level: 1, name: "Hideout" })).toHaveFocus();
    expect(rows()).toContain("Generator level 3");
    await user.click(view("Your levels"));
    expect(screen.getByRole("region", { name: "Your levels" })).toBeInTheDocument();
    expect(localStorage.getItem("tg:player-profile")).toBeNull();
  });

  it("is over for good with nothing to set, which is no progress of theirs", async () => {
    const user = await open();
    await user.click(screen.getByRole("button", { name: "Show my upgrades" }));
    expect(localStorage.getItem("tg:hideout")).toBeNull();
    cleanup();
    await open();
    expect(view("Upgrades")).toHaveAttribute("aria-pressed", "true");
  });

  it("is over once something is stored, as by an import", async () => {
    const user = await open();
    setLog(DESIGN_LOG);
    await awayAndBack(user);
    expect(view("Upgrades")).toHaveAttribute("aria-pressed", "true");
  });

  it("starts over once the hideout is removed, in the same visit too", async () => {
    const user = await open();
    await user.click(screen.getByRole("button", { name: "Show my upgrades" }));
    await user.click(view("Crafts"));
    act(() => clearPlayerProfile());
    await awayAndBack(user);
    expect(screen.getByRole("region", { name: "Set what you have built" })).toBeInTheDocument();
  });

  it("starts over from an entry it can't read, and leaves that alone", async () => {
    localStorage.setItem("tg:hideout", "{");
    await open();
    expect(screen.getByRole("region", { name: "Set what you have built" })).toBeInTheDocument();
    expect(localStorage.getItem("tg:hideout")).toBe("{");
  });
});

describe("what the player picks", () => {
  it("is kept for the visit", async () => {
    const user = await openAsPlayer();
    await user.selectOptions(goal(), "bitcoin-farm 3");
    await user.click(view("Crafts"));
    await user.click(screen.getByRole("button", { name: "3 hours" }));
    await user.selectOptions(screen.getByRole("combobox"), "Lavatory");
    await awayAndBack(user);
    expect(view("Crafts")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "3 hours" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("combobox")).toHaveDisplayValue("Lavatory");
    await user.click(view("Upgrades"));
    expect(goal()).toHaveDisplayValue(/^Bitcoin Farm 3/);
  });

  it("is all stations again when the one picked has no crafts any more", async () => {
    setTestProfile(DESIGN_GATE);
    setLog(DESIGN_LOG);
    let data = DATA;
    const builderData = { ...good, hideout: () => Promise.resolve(data) };
    await renderRoute("/hideout", { builderData });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Crafts" }));
    await user.selectOptions(screen.getByRole("combobox"), "Lavatory");
    cleanup();
    data = { ...DATA, crafts: DATA.crafts.filter(({ station }) => station !== "lavatory") };
    await renderRoute("/hideout", { builderData });
    await screen.findByRole("searchbox");
    expect(screen.getByRole("combobox")).toHaveDisplayValue("All stations");
    await waitFor(() => expect(rows("Crafts")).toContain("Bundle of wires ×8"));
  });

  it("can be a goal from the details, and no goal again", async () => {
    const user = await openAsPlayer();
    await user.click(row("upgrade-generator-3"));
    await user.click(details().getByRole("button", { name: "Show the way there" }));
    expect(goal()).toHaveDisplayValue(/^Generator 3/);
    expect(screen.getByText(/^Generator 3 takes \d+ upgrades/)).toHaveFocus();
    expect(rows()).not.toContain("Lavatory level 3");
    await user.click(details().getByRole("button", { name: "Stop aiming for it" }));
    expect(scope(/^Your next upgrades/)).toHaveAttribute("aria-pressed", "true");
    expect(scope(/^Your next upgrades/)).toHaveFocus();
  });

  it("stays the goal when a link goes to something else", async () => {
    const user = await openAsPlayer();
    await user.selectOptions(goal(), "bitcoin-farm 3");
    await user.click(row("upgrade-vents-3"));
    await user.click(details().getByRole("button", { name: "Air Filtering Unit 1" }));
    expect(details().getByRole("heading", { name: "Air Filtering Unit" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Details" })).toHaveFocus();
    expect(goal()).toHaveDisplayValue(/^Bitcoin Farm 3/);
  });
});

describe("items", () => {
  it("are ticked and typed, and nothing moves until the player goes elsewhere", async () => {
    const user = await openAsPlayer();
    await user.click(row("upgrade-vents-3"));
    const before = rows();
    const tick = details().getByRole("checkbox", { name: /^I have 4 Car battery/ });
    await user.click(tick);
    expect(tick).toBeChecked();
    expect(tick).toHaveFocus();
    await user.click(tick);
    // The one they had is still theirs.
    expect(count("Car battery")).toHaveValue("1");

    await user.clear(count("Car battery"));
    expect(count("Car battery")).toHaveValue("");
    await user.type(count("Car battery"), "4");
    expect(count("Car battery")).toHaveFocus();
    for (const box of details().getAllByRole("checkbox")) {
      if (!(box as HTMLInputElement).checked) await user.click(box);
    }
    expect(rows()).toEqual(before);
    expect(row("upgrade-vents-3")).toHaveTextContent("Ready");
    await user.click(row("upgrade-lavatory-3"));
    expect(rows().indexOf("Vents level 3")).toBeLessThan(before.indexOf("Vents level 3"));
  });

  it.each([
    ["one tick", (user) => user.click(details().getByRole("checkbox", { name: /Car battery/ }))],
    [
      "one count",
      (user) => user.click(screen.getByRole("button", { name: "One less Car battery" })),
    ],
    [
      "one typed",
      (user) => user.type(count("Car battery"), "{Backspace}4", { initialSelectionStart: 1 }),
    ],
  ] as [string, (user: ReturnType<typeof userEvent.setup>) => Promise<void>][])(
    "keep the rows where they are after %s",
    async (what, act) => {
      // With 4 of them Vents is higher up, and with 3 lower down.
      const has = what === "one count" ? "4 Car battery*" : "1 Car battery*";
      const user = await openAsPlayer(
        logOf(DESIGN_LEVELS, { ...DESIGN_LOG.items, ...counts(has) }),
      );
      await user.click(row("upgrade-vents-3"));
      const before = rows();
      await act(user);
      expect(rows()).toEqual(before);
      await user.click(row("upgrade-lavatory-3"));
      expect(rows()).not.toEqual(before);
    },
  );

  it.each([
    ["tick", () => details().getByRole("checkbox", { name: /Power cord/ })],
    ["count", () => details().getByRole("button", { name: "One more Power cord" })],
  ])("keep the details open that were there before the first %s", async (_, first) => {
    const user = await openAsPlayer();
    await user.click(first());
    expect(row("upgrade-rest-space-3")).toHaveAttribute("aria-pressed", "true");
    // Even when another tab puts something else first.
    setLog(logOf({}, stored().items));
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: "tg:hideout" })));
    expect(rows()[0]).not.toMatch(/^Rest Space/);
    expect(details().getByRole("heading", { name: "Rest Space" })).toBeInTheDocument();
  });

  it("forget what they were before a tick once they are counted, or something is built", async () => {
    const user = await openAsPlayer();
    const tick = () => details().getByRole("checkbox", { name: /Power cord/ });
    await user.click(row("upgrade-rest-space-3"));
    await user.click(tick());
    await user.click(count("Power cord"));
    await user.keyboard("3");
    await user.click(tick());
    expect(count("Power cord")).toHaveValue("5");
    await user.click(tick());
    expect(count("Power cord")).toHaveValue("3");

    await user.click(row("upgrade-vents-3"));
    await user.click(details().getByRole("checkbox", { name: /Car battery/ }));
    await user.click(row("upgrade-defective-wall-4"));
    await user.click(details().getByRole("button", { name: "Mark level 4 built" }));
    await user.click(row("upgrade-vents-3"));
    await user.click(details().getByRole("checkbox", { name: /Car battery/ }));
    expect(count("Car battery")).toHaveValue("0");
  });

  it("show what is stored once the field is left", async () => {
    const user = await openAsPlayer();
    await user.click(row("upgrade-vents-3"));
    await user.clear(count("Car battery"));
    expect(count("Car battery")).toHaveValue("");
    await user.tab();
    expect(count("Car battery")).toHaveValue("0");
  });

  it("stay above the list while they are open, had or not", async () => {
    const user = await openAsPlayer();
    await user.click(tiles("Find in raid").getByRole("button", { name: /^Car battery/ }));
    const more = screen.getByRole("button", { name: "One more Car battery" });
    for (let i = 0; i < 3; i++) await user.click(more);
    expect(more).toHaveFocus();
    expect(
      tiles("Find in raid").getByRole("button", { name: "Car battery, you have 4 of 4" }),
    ).toHaveAttribute("aria-pressed", "true");
    await user.click(row("upgrade-vents-3"));
    expect(
      tiles("Find in raid").queryByRole("button", { name: /^Car battery/ }),
    ).not.toBeInTheDocument();
  });

  it("lead to the crafts that make them, whatever the picked time", async () => {
    const user = await openAsPlayer();
    await user.click(view("Crafts"));
    await user.click(screen.getByRole("button", { name: "1 hour" }));
    await user.click(view("Upgrades"));
    await user.type(screen.getByRole("searchbox"), "capacitors");
    await user.click(list().getByRole("button", { name: /^Capacitors/ }));
    await user.click(details().getByRole("button", { name: /^Workbench/ }));
    expect(view("Crafts")).toHaveAttribute("aria-pressed", "true");
    expect(details().getByRole("heading", { name: /^Capacitors/ })).toBeInTheDocument();
    expect(document.activeElement).toHaveTextContent(/^Capacitors/);
    expect(document.activeElement).toHaveAttribute("aria-pressed", "true");
  });

  it("lead to a craft that takes longer than the picked time, with that time picked", async () => {
    const user = await openAsPlayer();
    await user.type(screen.getByRole("searchbox"), "ledx");
    await user.click(list().getByRole("button", { name: /^LEDX/ }));
    await user.click(
      details()
        .getAllByRole("button", { name: /^Medstation/ })
        .at(-1)!,
    );
    expect(screen.getByRole("button", { name: "A day" })).toHaveAttribute("aria-pressed", "true");
    expect(document.activeElement).toHaveTextContent(/^LEDX/);
  });
});

describe("a change of level", () => {
  it("takes the items, is told, takes focus, and can be undone", async () => {
    const user = await openAsPlayer();
    await user.click(row("upgrade-rest-space-3"));
    await user.click(details().getByRole("button", { name: "Mark level 3 built" }));
    expect(stored().levels).toEqual({ ...DESIGN_LEVELS, "rest-space": 3 });
    expect(message()).toHaveFocus();
    expect(message()).toHaveTextContent(
      "Rest Space is now level 3. You can now work on Library 1. Level 3’s items came off your counts.",
    );
    expect(rows()).toContain("Library level 1");
    await user.click(undo());
    expect(stored()).toEqual(DESIGN_LOG);
    expect(row("upgrade-rest-space-3")).toHaveFocus();
    expect(details().getByRole("heading", { name: "Rest Space" })).toBeInTheDocument();
  });

  it("leaves focus somewhere useful when the message is closed", async () => {
    const user = await openAsPlayer();
    await user.click(row("upgrade-rest-space-3"));
    await user.click(details().getByRole("button", { name: "Mark level 3 built" }));
    await user.click(within(message()).getByRole("button", { name: "Close" }));
    expect(screen.queryByLabelText("What changed")).not.toBeInTheDocument();
    expect(document.activeElement).not.toBe(document.body);
  });

  it("is told until the next count", async () => {
    const user = await openAsPlayer();
    const tell = async () => {
      await user.click(row("upgrade-vents-3"));
      await user.click(details().getByRole("button", { name: "Vents level 1" }));
      expect(message()).toBeInTheDocument();
    };
    await tell();
    await user.click(details().getAllByRole("checkbox")[0]!);
    expect(screen.queryByLabelText("What changed")).not.toBeInTheDocument();
    await user.click(details().getByRole("button", { name: "Vents level 2" }));
    await user.click(screen.getByRole("button", { name: "One more Car battery" }));
    expect(screen.queryByLabelText("What changed")).not.toBeInTheDocument();
  });

  it("down lowers what needs it, and keeps the details of that station", async () => {
    const user = await openAsPlayer();
    await user.click(row("upgrade-generator-3"));
    await user.click(details().getByRole("button", { name: "Generator level 0" }));
    expect(details().getByRole("heading", { name: "Generator" })).toBeInTheDocument();
    expect(details().getByText("Not built yet")).toBeInTheDocument();
    expect(message()).toHaveTextContent(/^Generator set to not built\. Lowered /);
    expect(document.activeElement).not.toBe(document.body);
    await user.click(undo());
    expect(stored()).toEqual(DESIGN_LOG);
  });

  it("shows when it was made in another tab", async () => {
    await openAsPlayer();
    setLog(logOf({ ...DESIGN_LEVELS, "rest-space": 3 }));
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: "tg:hideout" })));
    expect(rows()).toContain("Library level 1");
    expect(rows()).not.toContain("Rest Space level 3");
  });

  it("says when the browser doesn't keep it", async () => {
    const user = await openAsPlayer();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    await user.click(row("upgrade-rest-space-3"));
    await user.click(details().getByRole("button", { name: "Mark level 3 built" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/storage is full or turned off/);
    expect(message()).toHaveTextContent(/This isn’t saved/);
    expect(rows()).toContain("Library level 1");
    vi.restoreAllMocks();
    await user.click(undo());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("a hideout at either end", () => {
  const top = Object.fromEntries(DATA.stations.map(({ slug, levels }) => [slug, levels.length]));

  it("says so when everything is built", async () => {
    const user = await openAsPlayer(logOf(top));
    expect(
      list()
        .getAllByRole("heading")
        .map((el) => el.textContent),
    ).toEqual([`Finished ${DATA.stations.length}`]);
    expect(
      screen.getByText("Your hideout is finished. Every station is at its last level."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Find in raid" })).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    await user.click(view("Crafts"));
    expect(rows("Crafts").length).toBeGreaterThan(0);
  });

  it("keeps stations the data doesn't have, and reads a level above the last as the last", async () => {
    const user = await openAsPlayer(logOf({ ...top, vents: 9, gone: 2 }, counts("1 Bolts")));
    await user.click(view("Your levels"));
    expect(screen.getByRole("button", { name: "Vents level 3" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.click(screen.getByRole("button", { name: "Gym level 0" }));
    expect(stored().levels).toMatchObject({ gone: 2 });
  });
});

describe("prices", () => {
  it("come after the rest, without the upgrades moving", async () => {
    let arrive = (_: LivePrices) => {};
    const hideoutPrices = () => new Promise<LivePrices>((resolve) => (arrive = resolve));
    const user = await openAsPlayer(DESIGN_LOG, { hideoutPrices });
    const before = rows();
    expect(before).toContain("Lavatory level 3");
    expect(tiles("Find in raid").getByRole("button", { name: /^Car battery/ })).toBeVisible();
    expect(tiles("Buy or find").queryAllByRole("button", { name: /you have/ })).toEqual([]);
    await user.click(view("Crafts"));
    expect(screen.getByRole("status", { name: "Loading prices" })).toBeInTheDocument();
    await user.click(view("Upgrades"));
    await act(async () => {
      arrive(LIVE);
      await Promise.resolve();
    });
    await waitFor(() =>
      expect(tiles("Buy or find").getAllByRole("button", { name: /you have/ })).not.toEqual([]),
    );
    expect(rows()).toEqual(before);
  });

  it("can fail: the page says so, lists without them, and asks again", async () => {
    let fails = true;
    const hideoutPrices = () => (fails ? Promise.reject(new Error("no")) : good.hideoutPrices());
    const user = await openAsPlayer(DESIGN_LOG, { hideoutPrices });
    expect(
      await tiles("Buy or find").findByText(/^No prices right now/, {}, { timeout: 8_000 }),
    ).toBeInTheDocument();
    expect(
      tiles("Buy or find").getAllByRole("button", { name: /you have/ }).length,
    ).toBeGreaterThan(5);
    await user.click(view("Crafts"));
    expect(list("Crafts").getByText(/so these are by station/)).toBeInTheDocument();
    expect(rows("Crafts").length).toBeGreaterThan(5);
    expect(screen.getByRole("region", { name: "Crafts" })).not.toHaveTextContent("₽");
    fails = false;
    await user.click(list("Crafts").getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(screen.getByRole("region", { name: "Crafts" })).toHaveTextContent("₽"),
    );
    expect(document.activeElement).not.toBe(document.body);
  }, 15_000);
});

describe("a long list", () => {
  it("is cut, and goes on from there", async () => {
    const user = await openAsPlayer(logOf({ stash: 1 }));
    await user.click(scope(/^Everything left/));
    expect(rows()).toHaveLength(60);
    await user.click(list().getByRole("button", { name: /^Show all/ }));
    expect(rows().length).toBeGreaterThan(60);
    const all = [...document.querySelectorAll("[data-list-row]")];
    expect(all[60]).toContainElement(document.activeElement as HTMLElement);
  });

  it("shows an upgrade past its cut when a link goes there", async () => {
    const user = await openAsPlayer(logOf({ stash: 1 }));
    await user.click(scope(/^Everything left/));
    await user.click(row("upgrade-water-collector-3"));
    expect(document.getElementById("hideout-upgrade-booze-generator-1")).toBeNull();
    await user.click(details().getByRole("button", { name: "Booze Generator 1" }));
    expect(row("upgrade-booze-generator-1")).toHaveFocus();
  });

  it("is the same for crafts", async () => {
    const more = [1, 2].flatMap((n) => DATA.crafts.map((one) => ({ ...one, id: one.id + n })));
    const data = { ...DATA, crafts: [...more, ...DATA.crafts] };
    const user = await openAsPlayer(DESIGN_LOG, { hideout: () => Promise.resolve(data) });
    await user.click(view("Crafts"));
    expect(rows("Crafts")).toHaveLength(24);
    await user.click(list("Crafts").getByRole("button", { name: /^Show all/ }));
    const all = [...document.querySelectorAll("[data-list-row]")];
    expect(all.length).toBeGreaterThan(24);
    expect(all[24]).toContainElement(document.activeElement as HTMLElement);

    // Locked until Medstation 3, so it is among the last.
    await user.click(view("Upgrades"));
    await user.type(screen.getByRole("searchbox"), "ledx");
    await user.click(list().getByRole("button", { name: /^LEDX/ }));
    await user.click(
      details()
        .getAllByRole("button", { name: /^Medstation/ })
        .at(-1)!,
    );
    expect(document.activeElement).toHaveTextContent(/^LEDX/);
    expect(document.activeElement).toHaveAttribute("aria-pressed", "true");
  });

  it("of items shows all at a press, and the first ones at another", async () => {
    const user = await openAsPlayer();
    const buy = tiles("Buy or find");
    await user.click(buy.getByRole("button", { name: /^Show all \d+, buy or find$/ }));
    const fewer = buy.getByRole("button", { name: "Show fewer, buy or find" });
    expect(fewer).toHaveFocus();
    expect(fewer).toHaveAttribute("aria-expanded", "true");
    const hidden = () => buy.getAllByRole("listitem").filter((el) => el.matches(".hidden"));
    expect(hidden()).toEqual([]);
    await user.click(fewer);
    expect(hidden()).not.toEqual([]);
  });
});

describe("the player's quests", () => {
  const farming = { active: ["farming"] };

  it("are waited for before crafts are listed, which they can change the order of", async () => {
    setTestQuestLog(farming);
    let arrive = () => {};
    const quests = () =>
      new Promise<Awaited<ReturnType<typeof good.quests>>>((resolve) => {
        arrive = () => void good.quests().then(resolve);
      });
    const user = await openAsPlayer(DESIGN_LOG, { quests });
    await screen.findByText(/^Prices as of/);
    await user.click(view("Crafts"));
    expect(screen.getByRole("status", { name: "Loading prices" })).toBeInTheDocument();
    act(() => arrive());
    await waitFor(() => expect(rows("Crafts").length).toBeGreaterThan(5));
  });

  it("are only fetched when there are some", async () => {
    const quests = vi.fn(() => good.quests());
    await openAsPlayer(DESIGN_LOG, { quests });
    expect(quests).not.toHaveBeenCalled();
    cleanup();
    setTestQuestLog(farming);
    await openAsPlayer(DESIGN_LOG, { quests });
    await waitFor(() => expect(quests).toHaveBeenCalled());
  });

  it("are said to be left out when they don't load", async () => {
    setTestQuestLog(farming);
    await openAsPlayer(DESIGN_LOG, { quests: () => Promise.reject(new Error("no")) });
    expect(
      await screen.findByText(/^Your quests didn’t load/, {}, { timeout: 8_000 }),
    ).toBeInTheDocument();
    expect(rows()).toContain("Lavatory level 3");
  }, 15_000);
});

describe("where there is no room beside the list", () => {
  it("opens details under the row, and closes them again", () =>
    inPhone(async () => {
      const user = await openAsPlayer();
      const vents = row("upgrade-vents-3");
      expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
      expect(vents).toHaveAttribute("aria-expanded", "false");
      await user.click(vents);
      expect(vents).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByRole("button", { name: "Mark level 3 built" })).toBeInTheDocument();
      await user.click(vents);
      expect(vents).toHaveAttribute("aria-expanded", "false");
    }));

  it("lets a row go to its group when another opens after a change of level", () =>
    inPhone(async () => {
      const user = await openAsPlayer();
      await user.click(row("upgrade-vents-3"));
      await user.click(screen.getByRole("button", { name: "Vents level 1" }));
      await user.click(row("upgrade-stash-3"));
      const after = rows();
      expect(row("upgrade-stash-3")).toHaveAttribute("aria-expanded", "true");
      cleanup();
      await open();
      expect(after).toEqual(rows());
    }));

  it("shows what has no row above the list, and goes back to the list after", () =>
    inPhone(async () => {
      const user = await openAsPlayer();
      await user.click(row("upgrade-vents-3"));
      await user.click(screen.getByRole("button", { name: "Generator 3" }));
      expect(row("upgrade-generator-3")).toHaveFocus();
      await user.selectOptions(goal(), "vents 3");
      await user.click(row("upgrade-vents-3"));
      await user.click(screen.getByRole("button", { name: "Generator 3" }));
      const card = screen.getByRole("region", { name: "Chosen station" });
      expect(card).toHaveFocus();
      await user.click(within(card).getByRole("button", { name: "Close" }));
      expect(row("upgrade-vents-3")).toHaveFocus();
    }));
});

describe("the search", () => {
  it("finds stations and items, and says when there is nothing", async () => {
    const user = await openAsPlayer();
    await user.type(screen.getByRole("searchbox"), "vents");
    expect(rows()).toContain("Vents level 3");
    await user.clear(screen.getByRole("searchbox"));
    await user.type(screen.getByRole("searchbox"), "xyzzy");
    expect(
      screen.getByText("Nothing left to build needs “xyzzy”, and no station has that name."),
    ).toBeInTheDocument();
    await user.click(view("Crafts"));
    expect(screen.getByRole("searchbox", { name: "Search crafts" })).toHaveValue("");
  });
});

it("says levels aren't checked without a profile", async () => {
  setLog(DESIGN_LOG);
  await open();
  expect(screen.getByText(/^Your level isn’t set/)).toBeInTheDocument();
  expect(screen.getByText("Prices are the cheapest flea listing or trader.")).toBeInTheDocument();
});

it("has a blank in place of a picture that doesn't load", async () => {
  const stations = DATA.stations.map((one) => ({ ...one, picture: `https://x.test/${one.slug}` }));
  await openAsPlayer(DESIGN_LOG, { hideout: () => Promise.resolve({ ...DATA, stations }) });
  const picture = row("upgrade-vents-3").querySelector("img")!;
  fireEvent.error(picture);
  expect(row("upgrade-vents-3").querySelector("img")).toBeNull();
  expect(row("upgrade-vents-3")).toHaveTextContent(/^Vents level 3/);
});

describe("data that doesn't load", () => {
  it("says so, and loads on another try", async () => {
    let fails = true;
    const hideout = () =>
      fails ? Promise.reject(new Error("The server said no.")) : good.hideout();
    await renderRoute("/hideout", { builderData: { ...good, hideout } });
    expect(await screen.findByText("Check your connection, then try again.")).toBeInTheDocument();
    expect(screen.queryByText(/The server said no/)).not.toBeInTheDocument();
    fails = false;
    await userEvent.setup().click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("searchbox")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Hideout", level: 1 })).toHaveFocus();
  });

  it("asks for a reload when it is from another deploy", async () => {
    const hideout = () => Promise.reject(new SnapshotVersionError(0));
    await renderRoute("/hideout", { builderData: { ...good, hideout } });
    expect(await screen.findByRole("button", { name: "Reload" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });
});

describe("from a link", () => {
  const to = (search: Record<string, string>) => `?${new URLSearchParams(search).toString()}`;

  it("opens an upgrade, and goes to its row", async () => {
    await openAsPlayer(DESIGN_LOG, {}, to({ upgrade: "vents 3" }));
    expect(view("Upgrades")).toHaveAttribute("aria-pressed", "true");
    expect(details().getByRole("heading", { name: /^Vents/ })).toBeInTheDocument();
    await waitFor(() => expect(row("upgrade-vents-3")).toHaveFocus());
  });

  it("opens one that is behind others, among all of them", async () => {
    await openAsPlayer(DESIGN_LOG, {}, to({ upgrade: "intelligence-center 3" }));
    expect(row("upgrade-intelligence-center-3")).toHaveAttribute("aria-pressed", "true");
  });

  it("opens a craft once prices have put it in its place", async () => {
    const { id } = craft("Bundle of wires");
    let arrive = (_: LivePrices) => {};
    const hideoutPrices = () => new Promise<LivePrices>((resolve) => (arrive = resolve));
    await openAsPlayer(DESIGN_LOG, { hideoutPrices }, to({ craft: id }));
    expect(view("Crafts")).toHaveAttribute("aria-pressed", "true");
    expect(document.body).toHaveFocus();
    await act(async () => {
      arrive(LIVE);
      await Promise.resolve();
    });
    const opened = () => list("Crafts").getAllByRole("button", { pressed: true });
    await waitFor(() => expect(opened()).toHaveLength(1));
    expect(opened()[0]!.id).toContain(id);
    await waitFor(() => expect(opened()[0]).toHaveFocus());
  });

  it("closes that craft when it is pressed on a phone", async () => {
    await inPhone(async () => {
      const { id } = craft("Bundle of wires");
      const user = await openAsPlayer(DESIGN_LOG, {}, to({ craft: id }));
      const opened = () => list("Crafts").queryAllByRole("button", { expanded: true });
      await waitFor(() => expect(opened()).toHaveLength(1));
      await user.click(opened()[0]!);
      expect(opened()).toHaveLength(0);
    });
  });

  it("shows it before the levels are set, which are still asked for later", async () => {
    const user = await open({}, to({ upgrade: "vents 1" }));
    expect(details().getByRole("heading", { name: /^Vents/ })).toBeInTheDocument();
    await awayAndBack(user);
    expect(screen.getByRole("region", { name: "Set what you have built" })).toBeInTheDocument();
  });

  it("can be followed on the page, and opens as ever when what it names isn't there", async () => {
    const user = await openAsPlayer(DESIGN_LOG, {}, to({ upgrade: "no-such 1" }));
    expect(document.body).toHaveFocus();
    await user.click(view("Crafts"));
    await act(() => user.router.navigate({ to: "/hideout", search: { upgrade: "vents 3" } }));
    expect(view("Upgrades")).toHaveAttribute("aria-pressed", "true");
    expect(row("upgrade-vents-3")).toHaveAttribute("aria-pressed", "true");
  });
});
